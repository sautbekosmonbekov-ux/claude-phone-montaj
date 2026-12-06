import React from "react";
import { AbsoluteFill, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing, delayRender, continueRender } from "remotion";
import { Video, Audio } from "@remotion/media";
import { loadFont } from "@remotion/fonts";

/* ---------- fonts (all free, Kyrgyz letters ң ү ө) ---------- */
const FONTS = {
  montserrat: "Montserrat Black Italic",
  oswald: "Oswald",
  script: "Bad Script",
  body: "Montserrat Bold",
  inter: "Inter",
  pixel: "Pixelify Sans",
  // owner's fonts (motion/public/fonts/user, private copy only)
  futura: "Futura Futuris Light",
  neutral: "Neutral Face",
  neutralBold: "Neutral Face Bold",
};
loadFont({ family: FONTS.montserrat, url: staticFile("fonts/Montserrat-BlackItalic.ttf") });
loadFont({ family: FONTS.oswald, url: staticFile("fonts/Oswald.ttf") });
loadFont({ family: FONTS.script, url: staticFile("fonts/BadScript-Regular.ttf") });
loadFont({ family: FONTS.body, url: staticFile("fonts/Montserrat-Bold.ttf") });
loadFont({ family: FONTS.inter, url: staticFile("fonts/Inter.ttf"), weight: "100 900" });
loadFont({ family: FONTS.pixel, url: staticFile("fonts/PixelifySans.ttf"), weight: "400 700" });
// owner's fonts live only in their private copy: load if the file is there, skip silently if not
const loadOptionalFont = (family: string, file: string) => {
  const h = delayRender(`optional font ${family}`);
  fetch(staticFile(file))
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("missing"))))
    .then((b) => new FontFace(family, b).load())
    .then((f) => { document.fonts.add(f); })
    .catch(() => undefined)
    .finally(() => continueRender(h));
};
loadOptionalFont(FONTS.futura, "fonts/user/FuturaFuturisLightC.ttf");
loadOptionalFont(FONTS.neutral, "fonts/user/NeutralFace.otf");
loadOptionalFont(FONTS.neutralBold, "fonts/user/NeutralFace-Bold.otf");

/* ---------- timeline format (written by Claude into work/timeline.json) ---------- */
type Word = { w: string; s?: "big" | "mid" | "small"; accent?: boolean; script?: boolean };
type Base = { t: number; d: number };
type TextEv = Base & { type: "text"; lines: Word[][]; y?: number; font?: keyof typeof FONTS; box?: boolean; sfx?: string | null };
type PillEv = Base & { type: "pill"; text: string; x?: number; y?: number; sfx?: string | null };
type CursorEv = Base & { type: "cursor"; x0?: number; y0?: number; x1?: number; y1?: number; sfx?: string | null };
type ZoomEv = Base & { type: "zoom"; scale?: number; x?: number; y?: number; sfx?: string | null };
type TitleEv = Base & { type: "title"; text: string; sub?: string; sfx?: string | null };
type SfxEv = Base & { type: "sfx"; file: string; volume?: number };
// library animation (rendered to motion/public/scenes/<src>.mp4 by `montaj.py scene`)
type SceneEv = Base & { type: "scene"; src: string; mode?: "full" | "split" | "pip"; from?: number; faceY?: number; sfx?: string | null };
export type Ev = TextEv | PillEv | CursorEv | ZoomEv | TitleEv | SfxEv | SceneEv;
export type Timeline = {
  video: string; width: number; height: number; fps: number; duration: number;
  accent?: string; name?: string; events: Ev[]; sfxVolume?: number;
};

const DEFAULT_SFX: Record<string, string | null> = { text: "pop", pill: "click", cursor: "click", zoom: "whoosh", title: "rise", scene: "whoosh", sfx: null };
// "pop" -> sfx/pop.wav (built-in), "pack/whoosh/short2.mp3" -> sfx/pack/whoosh/short2.mp3 (the user's pack)
const sfxFile = (n: string) => (n.includes("/") ? `sfx/${n}` : `sfx/${n.replace(/\.wav$/, "")}.wav`);

/* ---------- helpers ---------- */
const useT = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return { f, fps, sec: f / fps };
};
const pop = (f: number, fps: number, delay = 0) => spring({ frame: f - delay, fps, config: { damping: 12, stiffness: 180, mass: 0.6 } });
const outFade = (f: number, total: number, len = 6) => interpolate(f, [total - len, total], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

/* ---------- kinetic text: mixed sizes, accent word, word-by-word bounce + blur ---------- */
const KineticText: React.FC<{ ev: TextEv; accent: string; name: string }> = ({ ev, accent, name }) => {
  const { f, fps } = useT();
  const { width, height } = useVideoConfig();
  const total = Math.round(ev.d * fps);
  const unit = width / 1080;
  const base = { big: 128, mid: 82, small: 50 };
  // Auto-fit: estimate each line's width and shrink the whole block so nothing goes off screen (max 88% width).
  const charW = (wd: Word) => {
    const s = wd.s ?? "mid";
    const k = wd.script ? 0.45 * 1.35 : s === "big" ? 0.74 : s === "mid" ? 0.62 : 0.55;
    return k * base[s];
  };
  const lineW = (line: Word[]) => line.reduce((a, wd) => a + wd.w.length * charW(wd), 0) + (line.length - 1) * 18;
  const widest = Math.max(1, ...ev.lines.map(lineW));
  const fit = Math.min(1, 950 / widest);
  const sizes = { big: base.big * fit * unit, mid: base.mid * fit * unit, small: base.small * fit * unit };
  let idx = 0;
  const fade = outFade(f, total);
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center" }}>
      <div style={{ position: "absolute", top: height * (ev.y ?? 0.6), width: "100%", display: "flex", flexDirection: "column", alignItems: "center", opacity: fade, transform: `translateY(-50%)` }}>
        {ev.lines.map((line, li) => (
          <div key={li} style={{ display: "flex", alignItems: "baseline", gap: 18 * unit, lineHeight: 0.95, marginTop: li ? -4 * unit : 0 }}>
            {line.map((wd, wi) => {
              const delay = idx++ * 3;
              const p = pop(f, fps, delay);
              const blur = interpolate(f - delay, [0, 5], [14, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
              const size = sizes[wd.s ?? "mid"] * (wd.script ? 1.35 : 1);
              const isBig = (wd.s ?? "mid") === "big";
              const family = wd.script ? FONTS.script : FONTS[ev.font ?? (isBig ? "montserrat" : "montserrat")];
              const word = (
                <span
                  style={{
                    fontFamily: family,
                    fontSize: size,
                    color: wd.accent ? accent : "#fff",
                    textTransform: wd.script ? "none" : isBig ? "uppercase" : "none",
                    fontStyle: wd.s === "small" && !wd.script ? "italic" : undefined,
                    letterSpacing: isBig ? -2 * unit : 0,
                    textShadow: `0 ${6 * unit}px ${24 * unit}px rgba(0,0,0,0.55)`,
                    display: "inline-block",
                    transform: `scale(${0.6 + 0.4 * p}) translateY(${(1 - p) * 30 * unit}px)`,
                    filter: `blur(${blur}px)`,
                    opacity: Math.min(1, p * 1.4),
                    position: "relative",
                    WebkitTextStroke: isBig ? `${1.5 * unit}px rgba(0,0,0,0.15)` : undefined,
                  }}
                >
                  {wd.w}
                </span>
              );
              if (!(ev.box && wd.accent)) return <React.Fragment key={wi}>{word}</React.Fragment>;
              const bp = pop(f, fps, delay + 6);
              return (
                <span key={wi} style={{ position: "relative", display: "inline-block" }}>
                  {word}
                  <SelectBox progress={bp} accent={accent} unit={unit} name={name} />
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

/* designer-style selection frame with corner handles + name tag */
const SelectBox: React.FC<{ progress: number; accent: string; unit: number; name: string }> = ({ progress, accent, unit, name }) => {
  const h = 14 * unit;
  const corner = (s: React.CSSProperties) => <div style={{ position: "absolute", width: h, height: h, background: "#fff", border: `${2 * unit}px solid ${accent}`, ...s }} />;
  return (
    <div style={{ position: "absolute", inset: `${-6 * unit}px ${-10 * unit}px`, border: `${3 * unit}px solid ${accent}`, opacity: progress, transform: `scale(${0.9 + 0.1 * progress})` }}>
      {corner({ left: -h / 2, top: -h / 2 })}
      {corner({ right: -h / 2, top: -h / 2 })}
      {corner({ left: -h / 2, bottom: -h / 2 })}
      {corner({ right: -h / 2, bottom: -h / 2 })}
      <div style={{ position: "absolute", right: -60 * unit, bottom: -70 * unit, display: "flex", alignItems: "flex-start", gap: 4 * unit }}>
        <CursorIcon size={40 * unit} color={accent} />
        <span style={{ marginTop: 26 * unit, background: accent, color: "#111", fontFamily: FONTS.body, fontSize: 24 * unit, padding: `${4 * unit}px ${12 * unit}px`, borderRadius: 30 * unit, whiteSpace: "nowrap" }}>{name}</span>
      </div>
    </div>
  );
};

const CursorIcon: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ filter: "drop-shadow(0 2px 4px rgba(0,0,0,.4))" }}>
    <path d="M3 2l7.5 19 2.4-7.6L20.5 11z" fill={color} stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);

/* ---------- pill badge ---------- */
const Pill: React.FC<{ ev: PillEv; accent: string }> = ({ ev, accent }) => {
  const { f, fps } = useT();
  const { width, height } = useVideoConfig();
  const unit = width / 1080;
  const p = pop(f, fps);
  const fade = outFade(f, Math.round(ev.d * fps));
  return (
    <div style={{ position: "absolute", left: width * (ev.x ?? 0.5), top: height * (ev.y ?? 0.42), transform: `translate(-50%,-50%) scale(${p}) rotate(${(1 - p) * -8}deg)`, opacity: fade }}>
      <div style={{ background: "rgba(255,255,255,0.95)", color: "#111", fontFamily: FONTS.body, fontSize: 40 * unit, padding: `${12 * unit}px ${30 * unit}px`, borderRadius: 100, boxShadow: `0 ${10 * unit}px ${30 * unit}px rgba(0,0,0,.35)`, display: "flex", alignItems: "center", gap: 12 * unit, whiteSpace: "nowrap" }}>
        <span style={{ width: 16 * unit, height: 16 * unit, borderRadius: 20, background: accent, boxShadow: `0 0 ${12 * unit}px ${accent}` }} />
        {ev.text}
      </div>
    </div>
  );
};

/* ---------- moving cursor ---------- */
const Cursor: React.FC<{ ev: CursorEv; accent: string; name: string }> = ({ ev, accent, name }) => {
  const { f, fps } = useT();
  const { width, height } = useVideoConfig();
  const unit = width / 1080;
  const total = Math.round(ev.d * fps);
  const k = interpolate(f, [0, total * 0.7], [0, 1], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  const x = interpolate(k, [0, 1], [ev.x0 ?? 0.85, ev.x1 ?? 0.55]) * width;
  const y = interpolate(k, [0, 1], [ev.y0 ?? 0.8, ev.y1 ?? 0.6]) * height;
  const press = f > total * 0.7 && f < total * 0.7 + 4 ? 0.85 : 1;
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: outFade(f, total), transform: `scale(${press})`, display: "flex", gap: 4 * unit }}>
      <CursorIcon size={56 * unit} color={accent} />
      <span style={{ marginTop: 38 * unit, background: accent, color: "#111", fontFamily: FONTS.body, fontSize: 26 * unit, padding: `${4 * unit}px ${12 * unit}px`, borderRadius: 30 * unit, whiteSpace: "nowrap" }}>{name}</span>
    </div>
  );
};

/* ---------- full-screen title card over blurred video ---------- */
const Title: React.FC<{ ev: TitleEv; accent: string }> = ({ ev, accent }) => {
  const { f, fps } = useT();
  const { width } = useVideoConfig();
  const unit = width / 1080;
  const total = Math.round(ev.d * fps);
  const p = pop(f, fps);
  const bg = interpolate(f, [0, 6, total - 6, total], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ backdropFilter: `blur(${18 * bg}px)`, background: `rgba(5,7,13,${0.55 * bg})`, justifyContent: "center", alignItems: "center", opacity: outFade(f, total) }}>
      <div style={{ transform: `scale(${0.7 + 0.3 * p})`, textAlign: "center", padding: `0 ${60 * unit}px` }}>
        <div style={{ fontFamily: FONTS.montserrat, fontSize: 120 * unit, color: "#fff", textTransform: "uppercase", lineHeight: 0.95, textShadow: `0 0 ${30 * unit}px ${accent}88` }}>{ev.text}</div>
        {ev.sub ? (
          <div style={{ display: "inline-block", marginTop: 30 * unit, background: accent, color: "#111", fontFamily: FONTS.montserrat, fontSize: 56 * unit, padding: `${8 * unit}px ${28 * unit}px`, borderRadius: 14 * unit, transform: "skewX(-8deg) rotate(-2deg)" }}>{ev.sub}</div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/* ---------- library scene: full screen insert, split screen (scene on top, speaker below) or picture-in-picture ---------- */
const sceneK = (sec: number, e: SceneEv) =>
  interpolate(sec, [e.t, e.t + 0.4, e.t + e.d - 0.35, e.t + e.d], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });

const Scene: React.FC<{ ev: SceneEv }> = ({ ev }) => {
  const { f, fps } = useT();
  const { width, height } = useVideoConfig();
  const unit = width / 1080;
  const k = sceneK(ev.t + f / fps, ev);
  const mode = ev.mode ?? "full";
  const video = (
    <Video src={staticFile(`scenes/${ev.src.replace(/\.mp4$/, "")}.mp4`)} muted trimBefore={Math.round((ev.from ?? 0) * fps)}
      style={{ width: "100%", height: "100%", objectFit: "cover" }} />
  );
  if (mode === "split") {
    return (
      <div style={{ position: "absolute", left: 0, top: 0, width, height: height / 2, overflow: "hidden", transform: `translateY(${(k - 1) * height * 0.5}px)`,
        boxShadow: `0 ${8 * unit}px ${30 * unit}px rgba(0,0,0,.35)` }}>
        {/* full-size scene, its middle half shows (scene content is centred) */}
        <div style={{ position: "absolute", left: 0, top: -height / 4, width, height }}>{video}</div>
      </div>
    );
  }
  if (mode === "pip") {
    const w = width * 0.46, h = w * 16 / 9;
    return (
      <div style={{ position: "absolute", left: width - w - 40 * unit, top: 170 * unit, width: w, height: h, borderRadius: 36 * unit, overflow: "hidden",
        border: `${6 * unit}px solid #fff`, boxShadow: `0 ${20 * unit}px ${50 * unit}px rgba(0,0,0,.4)`, opacity: k,
        transform: `scale(${0.85 + 0.15 * k}) rotate(${(1 - k) * 6}deg)` }}>{video}</div>
    );
  }
  return <AbsoluteFill style={{ opacity: k, transform: `scale(${1.08 - 0.08 * k})` }}>{video}</AbsoluteFill>;
};

/* while a split scene is on, the speaker slides into the lower half (face from faceY to ~0.72 of the height) */
const splitShift = (sec: number, events: Ev[]) => {
  let y = 0;
  for (const e of events) if (e.type === "scene" && e.mode === "split") y = Math.max(y, sceneK(sec, e) * (0.72 - (e.faceY ?? 0.3)));
  return y;
};

/* ---------- zoom (punch-in) on the base video ---------- */
const zoomAt = (sec: number, events: Ev[]) => {
  let s = 1, ox = 0.5, oy = 0.4;
  for (const e of events) {
    if (e.type !== "zoom") continue;
    const k = interpolate(sec, [e.t, e.t + 0.35, e.t + e.d - 0.35, e.t + e.d], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
    if (k > 0) { s = 1 + (Math.min(e.scale ?? 1.12, 1.15) - 1) * k; ox = e.x ?? 0.5; oy = e.y ?? 0.4; }
  }
  return { s, ox, oy };
};

export const Montage: React.FC<Timeline> = (tl) => {
  const { sec, fps } = useT();
  const accent = tl.accent ?? "#FFD21F";
  const name = tl.name ?? "@username";
  const z = zoomAt(sec, tl.events);
  const shift = splitShift(sec, tl.events);
  const vol = tl.sfxVolume ?? 0.6;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <AbsoluteFill style={{ transform: `translateY(${shift * 100}%) scale(${z.s})`, transformOrigin: `${z.ox * 100}% ${z.oy * 100}%` }}>
        <Video src={staticFile(tl.video)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </AbsoluteFill>
      {tl.events.map((e, i) => {
        const from = Math.round(e.t * fps);
        const dur = Math.max(1, Math.round(e.d * fps));
        const sfxName = e.type === "sfx" ? e.file : e.sfx === undefined ? DEFAULT_SFX[e.type] : e.sfx;
        const sfx = sfxName ? (
          <Sequence from={from} durationInFrames={Math.round(1.5 * fps)} layout="none">
            <Audio src={staticFile(sfxFile(sfxName))} volume={e.type === "sfx" ? e.volume ?? vol : vol} />
          </Sequence>
        ) : null;
        let node: React.ReactNode = null;
        if (e.type === "scene") node = <Scene ev={e} />;
        if (e.type === "text") node = <KineticText ev={e} accent={accent} name={name} />;
        if (e.type === "pill") node = <Pill ev={e} accent={accent} />;
        if (e.type === "cursor") node = <Cursor ev={e} accent={accent} name={name} />;
        if (e.type === "title") node = <Title ev={e} accent={accent} />;
        return (
          <React.Fragment key={i}>
            {node ? <Sequence from={from} durationInFrames={dur}>{node}</Sequence> : null}
            {sfx}
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};
