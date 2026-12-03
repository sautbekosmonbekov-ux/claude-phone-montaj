#!/usr/bin/env python3
"""Phone montage pipeline for Claude Code cloud sessions.

Stage 1  prepare : download video -> transcribe -> work/lines.json (Claude fixes the text here)
Stage 2  render  : cut pauses -> burn animated subtitles -> output/<name>.mp4 (under 95 MB)

  python scripts/montaj.py prepare --url "<Google Drive / direct link>" [--lang ru]
  python scripts/montaj.py prepare --file input/video.mp4
  python scripts/montaj.py render [--no-cut] [--style yellow|blue|white] [--pos 0.72]
"""
import argparse, json, os, re, subprocess, sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ROOT = Path(__file__).resolve().parent.parent
WORK, INP, OUT, FONTS = ROOT / "work", ROOT / "input", ROOT / "output", ROOT / "fonts"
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
                                   "stream=width,height:stream_side_data=rotation:format=duration",
                                   "-of", "json", str(path)])
    j = json.loads(out)
    s = j["streams"][0]
    w, h = int(s["width"]), int(s["height"])
    rot = next((int(d.get("rotation", 0)) for d in s.get("side_data_list", []) if "rotation" in d), 0)
    if abs(rot) % 180 == 90:  # phone videos: stored landscape, shown vertical (ffmpeg auto-rotates)
        w, h = h, w
    return w, h, float(j["format"]["duration"])


# ---------------- stage 1 ----------------
def fetch(url):
    """Google Drive share links and plain direct links."""
    dst = INP / "source.mp4"
    m = re.search(r"/d/([\w-]{20,})", url) or re.search(r"[?&]id=([\w-]{20,})", url)
    if "drive.google.com" in url and m:
        # direct endpoint first: it needs no *.googleusercontent.com redirect (often blocked by the network policy)
        subprocess.run(["curl", "-sS", "-L", "--fail", "-o", str(dst),
                        f"https://drive.usercontent.google.com/download?id={m.group(1)}&export=download&confirm=t"])
        if not dst.exists() or dst.stat().st_size < 10000 or b"<html" in dst.read_bytes()[:2000].lower():
            import gdown
            gdown.download(id=m.group(1), output=str(dst), quiet=False)
    else:
        run(["curl", "-L", "--fail", "-o", str(dst), url])
    if not dst.exists() or dst.stat().st_size < 10000:
        sys.exit("Видео жүктөлгөн жок. Drive шилтемеси «Все, у кого есть ссылка» деп ачык экенин текшериңиз.")
    return dst


def transcribe(video, lang):
    from faster_whisper import WhisperModel
    import numpy as np
    # decode with ffmpeg ourselves: faster-whisper's own decoder breaks with some PyAV versions
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(video), "-ac", "1", "-ar", "16000",
                                   "-f", "f32le", "-"])
    audio = np.frombuffer(raw, dtype=np.float32)
    model = WhisperModel(os.environ.get("WHISPER_MODEL", "small"), device="cpu", compute_type="int8")
    segs, info = model.transcribe(audio, language=lang or None, word_timestamps=True, vad_filter=True)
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


def build_ass(lines, w, h, style, pos, handle="", dur=0.0):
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
Style: Tag,Montserrat Black,{round(size * 0.55)},&H30FFFFFF,&H30FFFFFF,&H60000000,&H00000000,0,1,0,0,100,100,0,0,1,{max(2, size // 28)},0,8,60,60,{round(h * 0.13)},1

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
    if handle:  # author's name, small and semi-transparent, for the whole video
        ev.append(f"Dialogue: 1,{ass_time(0)},{ass_time(dur + 1)},Tag,,0,0,0,,{handle}")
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
    new_dur = sum(e - s for s, e in iv)
    (WORK / "subs.ass").write_text(build_ass(cut_lines, w, h, a.style, a.pos, a.handle, new_dur), encoding="utf-8")

    sel = "+".join(f"between(t,{s},{e})" for s, e in iv)
    vf = f"select='{sel}',setpts=N/FRAME_RATE/TB,subtitles=work/subs.ass:fontsdir=fonts"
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
    pr.add_argument("--handle", default="", help="author name shown at the top, e.g. @name")
    a = p.parse_args()
    if a.cmd == "prepare" and not (a.url or a.file):
        sys.exit("--url же --file керек")
    prepare(a) if a.cmd == "prepare" else render(a)
