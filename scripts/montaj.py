#!/usr/bin/env python3
"""Phone montage pipeline for Claude Code cloud sessions.

Stage 1  prepare : download video -> transcribe -> work/lines.json (Claude fixes the text here)
Stage 2  render  : cut pauses -> burn animated subtitles -> output/<name>.mp4 (under 95 MB)

  python scripts/montaj.py prepare --url "<Google Drive / direct link>" [--lang ru]
  python scripts/montaj.py prepare --file input/video.mp4
  python scripts/montaj.py render [--no-cut] [--style yellow|blue|white] [--pos 0.72]   (simple subtitles)
  python scripts/montaj.py cut  ->  write work/timeline.json  ->  python scripts/montaj.py motion --name x   (motion graphics)
"""
import argparse, json, os, re, subprocess, sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ROOT = Path(__file__).resolve().parent.parent
WORK, INP, OUT = ROOT / "work", ROOT / "input", ROOT / "output"
MOTION = ROOT / "motion"
FONTS = MOTION / "public" / "fonts"
for d in (WORK, INP, OUT):
    d.mkdir(exist_ok=True)

STYLES = {  # ASS colours are &HBBGGRR
    "yellow": ("&H00FFFFFF", "&H001FD2FF"),  # white text, active word yellow
    "blue":   ("&H00FFFFFF", "&H00FF7B1E"),  # white text, active word electric blue
    "white":  ("&H00FFFFFF", "&H00FFFFFF"),
}


def run(cmd):
    print("+", " ".join(str(c) for c in cmd)[:300], flush=True)
    subprocess.run(cmd, check=True, cwd=ROOT)


def probe(path):
    out = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                   "stream=width,height:format=duration", "-of", "json", str(path)])
    j = json.loads(out)
    s = j["streams"][0]
    return int(s["width"]), int(s["height"]), float(j["format"]["duration"])


# ---------------- stage 1 ----------------
def fetch(url):
    """Google Drive share links and plain direct links."""
    dst = INP / "source.mp4"
    m = re.search(r"/d/([\w-]{20,})", url) or re.search(r"[?&]id=([\w-]{20,})", url)
    if "drive.google.com" in url and m:
        import gdown
        gdown.download(id=m.group(1), output=str(dst), quiet=False)
    else:
        run(["curl", "-L", "--fail", "-o", str(dst), url])
    if not dst.exists() or dst.stat().st_size < 10000:
        sys.exit("Видео жүктөлгөн жок. Drive шилтемеси «Все, у кого есть ссылка» деп ачык экенин текшериңиз.")
    return dst


def transcribe(video, lang):
    from faster_whisper import WhisperModel
    wav = WORK / "audio.wav"
    run(["ffmpeg", "-y", "-v", "error", "-i", str(video), "-ac", "1", "-ar", "16000", str(wav)])
    model = WhisperModel(os.environ.get("WHISPER_MODEL", "small"), device="cpu", compute_type="int8")
    segs, info = model.transcribe(str(wav), language=lang or None, word_timestamps=True, vad_filter=True)
    words = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)}
             for s in segs for w in (s.words or []) if w.word.strip()]
    print(f"language={info.language} words={len(words)}")
    return words


def chunk(words, max_words=3, max_chars=18):
    """Group words into short subtitle lines (2-3 words, like Reels captions)."""
    lines, cur = [], []
    for w in words:
        text = " ".join(x["w"] for x in cur + [w])
        gap = w["s"] - cur[-1]["e"] if cur else 0
        if cur and (len(cur) >= max_words or len(text) > max_chars or gap > 0.6):
            lines.append(cur)
            cur = []
        cur.append(w)
    if cur:
        lines.append(cur)
    return [{"text": " ".join(x["w"] for x in l), "s": l[0]["s"], "e": l[-1]["e"]} for l in lines]


def prepare(a):
    video = fetch(a.url) if a.url else Path(a.file)
    if video.resolve() != (INP / "source.mp4").resolve():
        run(["ffmpeg", "-y", "-v", "error", "-i", str(video), "-c", "copy", str(INP / "source.mp4")])
    w, h, dur = probe(INP / "source.mp4")
    has_audio = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                                "-of", "csv=p=0", str(INP / "source.mp4")], capture_output=True, text=True).stdout.strip()
    words = transcribe(INP / "source.mp4", a.lang) if has_audio else []
    if not has_audio:
        print("Бул видеодо үн жок — субтитр жок, тыныгуу кесилбейт.")
    (WORK / "words.json").write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding="utf-8")
    lines = chunk(words)
    (WORK / "lines.json").write_text(json.dumps(lines, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nOK: {w}x{h}, {dur:.1f}s, {len(lines)} lines -> work/lines.json")
    print("Next: fix the text in work/lines.json (keep s/e), then run: python scripts/montaj.py render")


# ---------------- stage 2 ----------------
def keep_intervals(words, dur, gap=0.35, pad=0.08):
    """Speech intervals: words closer than `gap` are merged, small padding around each."""
    if not words:
        return [(0.0, dur)]
    iv = []
    for w in words:
        s, e = max(0.0, w["s"] - pad), min(dur, w["e"] + pad)
        if iv and s - iv[-1][1] < gap:
            iv[-1][1] = max(iv[-1][1], e)
        else:
            iv.append([s, e])
    return [(round(s, 3), round(e, 3)) for s, e in iv]


def remap(t, iv):
    """Time on the original clock -> time on the cut clock."""
    acc = 0.0
    for s, e in iv:
        if t < s:
            return acc
        if t <= e:
            return acc + (t - s)
        acc += e - s
    return acc


def ass_time(t):
    t = max(0.0, t)
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def build_ass(lines, w, h, style, pos):
    base, active = STYLES[style]
    size = round(h * 0.058)
    margin_v = round(h * (1 - pos))
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Montserrat Black,{size},{base},{base},&H00000000,&H64000000,0,1,0,0,100,100,0,0,1,{max(3, size // 14)},{max(2, size // 22)},2,60,60,{margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    for ln in lines:
        words = ln["text"].upper().split()
        if not words:
            continue
        s, e = ln["s"], ln["e"]
        total = sum(len(x) for x in words) or 1
        t = s
        for i, wd in enumerate(words):  # active word gets the accent colour, timed by its length
            d = (e - s) * len(wd) / total
            parts = [(f"{{\\c{active}}}{x}{{\\c{base}}}" if j == i else x) for j, x in enumerate(words)]
            pop = "{\\fscx108\\fscy108\\t(0,90,\\fscx100\\fscy100)}" if i == 0 else ""
            ev.append(f"Dialogue: 0,{ass_time(t)},{ass_time(t + d)},Cap,,0,0,0,,{pop}{' '.join(parts)}")
            t += d
    return head + "\n".join(ev) + "\n"


def render(a):
    src = INP / "source.mp4"
    if not src.exists():
        sys.exit("input/source.mp4 жок — адегенде prepare иштетиңиз.")
    w, h, dur = probe(src)
    words = json.loads((WORK / "words.json").read_text(encoding="utf-8"))
    lines = json.loads((WORK / "lines.json").read_text(encoding="utf-8"))
    iv = [(0.0, dur)] if a.no_cut else keep_intervals(words, dur)
    if lines and not a.no_cut:  # start on the first word, end right after the last one
        iv = [(max(s, lines[0]["s"] - 0.1), e) for s, e in iv]
    cut_lines = [{"text": l["text"], "s": remap(l["s"], iv), "e": remap(l["e"], iv)} for l in lines]
    (WORK / "subs.ass").write_text(build_ass(cut_lines, w, h, a.style, a.pos), encoding="utf-8")
    new_dur = sum(e - s for s, e in iv)

    sel = "+".join(f"between(t,{s},{e})" for s, e in iv)
    vf = f"select='{sel}',setpts=N/FRAME_RATE/TB,subtitles=work/subs.ass:fontsdir=motion/public/fonts"
    af = f"aselect='{sel}',asetpts=N/SR/TB"
    has_audio = bool(words)
    # bitrate so the file stays under ~95 MB (GitHub limit is 100 MB)
    vbit = int(min(12000, max(2500, 95 * 8192 / max(new_dur, 1) - 160)))
    name = a.name or "montaj"
    out = OUT / f"{name}.mp4"
    audio = ["-af", af, "-c:a", "aac", "-b:a", "160k"] if has_audio else ["-an"]
    run(["ffmpeg", "-y", "-v", "warning", "-stats", "-i", str(src), "-vf", vf, *audio,
         "-c:v", "libx264", "-preset", "veryfast", "-b:v", f"{vbit}k", "-maxrate", f"{int(vbit * 1.3)}k",
         "-bufsize", f"{vbit * 2}k", "-pix_fmt", "yuv420p",
         "-movflags", "+faststart", str(out)])
    mb = out.stat().st_size / 1e6
    print(f"\nOK: {out.relative_to(ROOT)}  {new_dur:.1f}s (original {dur:.1f}s)  {mb:.1f} MB")


# ---------------- motion graphics (Remotion) ----------------
def fps_of(path):
    r = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate",
                                 "-of", "csv=p=0", str(path)], text=True).strip().strip(",")
    n, d = (r.split("/") + ["1"])[:2]
    f = float(n) / float(d or 1)
    return 30 if f > 61 or f < 15 else round(f)


def cut(a):
    """Pauses removed, no subtitles -> work/cut.mp4 + timings on the new clock (cut_words.json, cut_lines.json)."""
    src = INP / "source.mp4"
    w, h, dur = probe(src)
    words = json.loads((WORK / "words.json").read_text(encoding="utf-8"))
    lines = json.loads((WORK / "lines.json").read_text(encoding="utf-8"))
    iv = [(0.0, dur)] if a.no_cut else keep_intervals(words, dur)
    if lines and not a.no_cut:
        iv = [(max(s, lines[0]["s"] - 0.1), e) for s, e in iv]
    sel = "+".join(f"between(t,{s},{e})" for s, e in iv)
    audio = ["-af", f"aselect='{sel}',asetpts=N/SR/TB", "-c:a", "aac", "-b:a", "192k"] if words else ["-an"]
    run(["ffmpeg", "-y", "-v", "warning", "-stats", "-i", str(src), "-vf", f"select='{sel}',setpts=N/FRAME_RATE/TB",
         *audio, "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", str(WORK / "cut.mp4")])
    cw = [{"w": x["w"], "s": round(remap(x["s"], iv), 2), "e": round(remap(x["e"], iv), 2)} for x in words]
    cl = [{"text": l["text"], "s": round(remap(l["s"], iv), 2), "e": round(remap(l["e"], iv), 2)} for l in lines]
    (WORK / "cut_words.json").write_text(json.dumps(cw, ensure_ascii=False, indent=1), encoding="utf-8")
    (WORK / "cut_lines.json").write_text(json.dumps(cl, ensure_ascii=False, indent=1), encoding="utf-8")
    _, _, nd = probe(WORK / "cut.mp4")
    meta = {"video": "cut.mp4", "width": w, "height": h, "fps": fps_of(src), "duration": round(nd, 2)}
    (WORK / "cut_meta.json").write_text(json.dumps(meta), encoding="utf-8")
    print(f"\nOK: work/cut.mp4 {nd:.1f}s  -> now write work/timeline.json (see CLAUDE.md), then: python scripts/montaj.py motion")


def motion(a):
    import shutil
    tl = json.loads((WORK / "timeline.json").read_text(encoding="utf-8"))
    meta = json.loads((WORK / "cut_meta.json").read_text(encoding="utf-8"))
    for k, v in meta.items():
        tl.setdefault(k, v)
    tl["video"] = "cut.mp4"
    (WORK / "timeline.final.json").write_text(json.dumps(tl, ensure_ascii=False), encoding="utf-8")
    shutil.copy(WORK / "cut.mp4", MOTION / "public" / "cut.mp4")
    npx = "npx.cmd" if os.name == "nt" else "npx"
    if not (MOTION / "node_modules").exists():
        subprocess.run(["npm.cmd" if os.name == "nt" else "npm", "install", "--no-audit", "--no-fund"], check=True, cwd=MOTION)
    name = a.name or "montaj"
    raw = WORK / f"{name}_raw.mp4"
    subprocess.run([npx, "remotion", "render", "src/index.ts", "Montage", str(raw), f"--props={WORK / 'timeline.final.json'}",
                    "--codec=h264", "--crf=18", f"--concurrency={a.concurrency}", "--log=warn"], check=True, cwd=MOTION)
    out = OUT / f"{name}.mp4"
    if raw.stat().st_size > 95e6:  # keep under GitHub's 100 MB
        vbit = int(95 * 8192 / tl["duration"] - 200)
        run(["ffmpeg", "-y", "-v", "warning", "-i", str(raw), "-c:v", "libx264", "-b:v", f"{vbit}k", "-c:a", "copy",
             "-movflags", "+faststart", str(out)])
    else:
        run(["ffmpeg", "-y", "-v", "warning", "-i", str(raw), "-c", "copy", "-movflags", "+faststart", str(out)])
    print(f"\nOK: {out.relative_to(ROOT)}  {tl['duration']:.1f}s  {out.stat().st_size / 1e6:.1f} MB")


LIB = ROOT / "library"


def scene(a):
    """Library animation -> motion/public/scenes/<NN>.mp4 for a {"type":"scene","src":"NN"} event.
    Step 1 (no --render): copy the scene to work/scenes/<id> so its texts/colours can be edited.
    Step 2 (--render): render the (edited) copy frame by frame."""
    import shutil
    if a.list:
        for s in json.loads((LIB / "catalog.json").read_text(encoding="utf-8")):
            print(f"{s['id']:28} {s['dur']:>4}s  {s['title']}")
        return
    nn = a.id.zfill(2)[:2]
    src = next((d for d in sorted(LIB.iterdir()) if d.is_dir() and d.name.startswith(nn + "-")), None)
    if not src:
        sys.exit(f"сцена {a.id} табылган жок (01…32): python scripts/montaj.py scene --list")
    dst = WORK / "scenes" / src.name
    if not dst.exists():
        shutil.copytree(src, dst, ignore=shutil.ignore_patterns("preview.mp4"))
        shared = WORK / "scenes" / "shared"
        if not shared.exists():
            shutil.copytree(LIB / "shared", shared)
        print(f"copied -> {dst.relative_to(ROOT)}  (edit index.html texts here, then add --render)")
        if not a.render:
            return
    if not (MOTION / "node_modules").exists():
        subprocess.run(["npm.cmd" if os.name == "nt" else "npm", "install", "--no-audit", "--no-fund"], check=True, cwd=MOTION)
    out = MOTION / "public" / "scenes" / f"{nn}.mp4"
    subprocess.run(["node", str(LIB / "render.mjs"), str(dst), str(out), "30"], check=True, cwd=MOTION)  # Chrome shared with Remotion in motion/node_modules/.remotion
    print(f'\nOK: {out.relative_to(ROOT)}  -> timeline event: {{"type":"scene","src":"{nn}","t":…,"d":…,"mode":"full|split|pip"}}')


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    pp = sub.add_parser("prepare")
    pp.add_argument("--url")
    pp.add_argument("--file")
    pp.add_argument("--lang", default="", help="ru / kk / en … empty = auto")
    pr = sub.add_parser("render")
    pr.add_argument("--no-cut", action="store_true")
    pr.add_argument("--style", default="yellow", choices=list(STYLES))
    pr.add_argument("--pos", type=float, default=0.72, help="subtitle height (0 top … 1 bottom)")
    pr.add_argument("--name", default="")
    pc = sub.add_parser("cut")
    pc.add_argument("--no-cut", action="store_true")
    pm = sub.add_parser("motion")
    pm.add_argument("--name", default="")
    pm.add_argument("--concurrency", default="4")
    ps = sub.add_parser("scene")
    ps.add_argument("--id", default="", help="01…32")
    ps.add_argument("--render", action="store_true", help="render work/scenes/<id> to motion/public/scenes/<NN>.mp4")
    ps.add_argument("--list", action="store_true")
    a = p.parse_args()
    if a.cmd == "prepare" and not (a.url or a.file):
        sys.exit("--url же --file керек")
    if a.cmd == "scene" and not (a.id or a.list):
        sys.exit("--id 01…32 же --list керек")
    {"prepare": prepare, "render": render, "cut": cut, "motion": motion, "scene": scene}[a.cmd](a)
