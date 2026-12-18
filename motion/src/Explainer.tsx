import React from "react";
import { AbsoluteFill, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import { loadFont } from "@remotion/fonts";

// Illustrated explainer in a dark "anatomy" style: header label + page counter, big title with one accent word,
// an illustration with animated highlights, and small info cards. Silent (voice is added later).

const F = { head: "XBold", black: "XBlack" };
loadFont({ family: F.head, url: staticFile("fonts/Montserrat-Bold.ttf") });
loadFont({ family: F.black, url: staticFile("fonts/Montserrat-BlackItalic.ttf") });

const BG = "#090F25";
const ACC = "#F7B731";
const CARD = "#111936";
const LINE = "#27325c";
const MUTED = "#8C95B8";
const LABEL = "ЖЫЛКЫНЫН ӨЗГӨЧӨЛҮКТӨРҮ";
const BODY = "horse/horse_body.jpg";
const HEAD = "horse/horse_head.jpg";
const IW = 2048, IH = 1152;

const ease = Easing.bezier(0.22, 1, 0.36, 1);
const useIn = (delay: number, dur = 18) => {
  const f = useCurrentFrame();
  return interpolate(f - delay, [0, dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
};

// ---------- text ----------
type Part = string | { a: string };
const Title: React.FC<{ parts: Part[]; delay?: number; size?: number; y?: number; center?: boolean }> = ({ parts, delay = 4, size = 88, y = 170, center }) => {
  const words: { w: string; acc: boolean }[] = [];
  parts.forEach((p) => (typeof p === "string" ? p : p.a).split(" ").filter(Boolean).forEach((w) => words.push({ w, acc: typeof p !== "string" })));
  return (
    <div style={{ position: "absolute", left: 70, right: 70, top: y, display: "flex", flexWrap: "wrap", gap: `0 ${size * 0.26}px`, justifyContent: center ? "center" : "flex-start" }}>
      {words.map((x, i) => <Word key={i} delay={delay + i * 3} size={size} acc={x.acc}>{x.w}</Word>)}
    </div>
  );
};
const Word: React.FC<{ delay: number; size: number; acc: boolean; children: string }> = ({ delay, size, acc, children }) => {
  const p = useIn(delay, 16);
  return (
    <span style={{ fontFamily: F.head, fontSize: size, lineHeight: 1.12, color: acc ? ACC : "#fff", opacity: p, transform: `translateY(${(1 - p) * 40}px)`, display: "inline-block", letterSpacing: -1 }}>{children}</span>
  );
};
const Sub: React.FC<{ text: string; y: number; delay?: number; size?: number; center?: boolean; color?: string }> = ({ text, y, delay = 14, size = 38, center, color = MUTED }) => {
  const p = useIn(delay);
  return <div style={{ position: "absolute", left: 70, right: 70, top: y, fontFamily: F.head, fontSize: size, color, opacity: p, transform: `translateY(${(1 - p) * 24}px)`, textAlign: center ? "center" : "left", lineHeight: 1.3 }}>{text}</div>;
};

const Header: React.FC<{ n: number }> = ({ n }) => {
  const p = useIn(0, 12);
  return (
    <div style={{ position: "absolute", left: 70, right: 70, top: 96, display: "flex", justifyContent: "space-between", fontFamily: F.head, fontSize: 24, letterSpacing: 4, color: MUTED, opacity: p }}>
      <span>{LABEL}</span>
      <span>{String(n).padStart(2, "0")} / 08</span>
    </div>
  );
};

// ---------- cards ----------
const Card: React.FC<{ x: number; y: number; w: number; label?: string; delay: number; accent?: boolean; children: React.ReactNode }> = ({ x, y, w, label, delay, accent, children }) => {
  const p = useIn(delay);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, background: CARD, border: `2px solid ${accent ? ACC : LINE}`, borderRadius: 24, padding: "24px 30px",
      opacity: p, transform: `translateY(${(1 - p) * 40}px) scale(${0.96 + 0.04 * p})`, boxShadow: accent ? `0 0 40px ${ACC}33` : "none" }}>
      {label && <div style={{ fontFamily: F.head, fontSize: 22, letterSpacing: 3, color: ACC, marginBottom: 10 }}>{label}</div>}
      <div style={{ fontFamily: F.head, fontSize: 38, color: "#fff", lineHeight: 1.25 }}>{children}</div>
    </div>
  );
};
const A: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ color: ACC }}>{children}</span>;
const Pill: React.FC<{ y: number; delay: number; children: React.ReactNode }> = ({ y, delay, children }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - delay, fps, config: { damping: 12, mass: 0.6 } });
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: y, display: "flex", justifyContent: "center" }}>
      <div style={{ background: ACC, color: "#111", fontFamily: F.head, fontSize: 40, padding: "16px 36px", borderRadius: 100, transform: `scale(${s})`, boxShadow: `0 10px 40px ${ACC}55` }}>{children}</div>
    </div>
  );
};

// ---------- illustration stage ----------
type Cam = { cx: number; cy: number; s: number };
const Stage: React.FC<{ src: string; y: number; h: number; from: Cam; to: Cam; dur: number; radius?: number; inset?: number; children?: React.ReactNode }> = ({ src, y, h, from, to, dur, radius = 0, inset = 0, children }) => {
  const f = useCurrentFrame();
  const t = interpolate(f, [0, dur], [0, 1], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.ease) });
  const cx = from.cx + (to.cx - from.cx) * t, cy = from.cy + (to.cy - from.cy) * t, s = from.s + (to.s - from.s) * t;
  const w = 1080 - inset * 2;
  const op = useIn(0, 14);
  return (
    <div style={{ position: "absolute", left: inset, top: y, width: w, height: h, overflow: "hidden", borderRadius: radius, opacity: op, border: radius ? `2px solid ${LINE}` : "none" }}>
      <div style={{ position: "absolute", left: w / 2 - cx * s, top: h / 2 - cy * s, width: IW * s, height: IH * s }}>
        <Img src={staticFile(src)} style={{ width: "100%", height: "100%" }} />
        <svg viewBox={`0 0 ${IW} ${IH}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>{children}</svg>
      </div>
      {/* soft edge fade into the background */}
      {!radius && <div style={{ position: "absolute", inset: 0, background: `linear-gradient(${BG} 0%, transparent 8%, transparent 90%, ${BG} 100%)` }} />}
    </div>
  );
};

const Ring: React.FC<{ x: number; y: number; r: number; delay: number; n?: number; sw?: number }> = ({ x, y, r, delay, n, sw = 10 }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - delay, fps, config: { damping: 10, mass: 0.7 } });
  const pulse = 1 + 0.06 * Math.sin((f - delay) / 6);
  if (f < delay) return null;
  return (
    <g transform={`translate(${x} ${y}) scale(${s * pulse})`}>
      <circle r={r} fill={`${ACC}33`} stroke={ACC} strokeWidth={sw} style={{ filter: `drop-shadow(0 0 18px ${ACC})` }} />
      {n !== undefined && (
        <g transform={`translate(${r * 0.75} ${-r * 0.75})`}>
          <circle r={34} fill={ACC} />
          <text textAnchor="middle" dy={14} fontFamily={F.head} fontSize={40} fill="#111">{n}</text>
        </g>
      )}
    </g>
  );
};
const Path: React.FC<{ d: string; delay: number; dur?: number; sw?: number }> = ({ d, delay, dur = 24, sw = 26 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f - delay, [0, dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  return <path d={d} pathLength={1} fill="none" stroke={ACC} strokeOpacity={0.85} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round"
    strokeDasharray="1 1" strokeDashoffset={1 - p} style={{ filter: `drop-shadow(0 0 14px ${ACC})` }} />;
};
const Glow: React.FC<{ x: number; y: number; rx: number; ry: number; delay: number; color: string; beat?: number }> = ({ x, y, rx, ry, delay, color, beat = 0 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f - delay, [0, 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const b = beat ? 1 + 0.12 * Math.pow(Math.max(0, Math.sin((f - delay) / beat)), 8) : 1;
  return (
    <g transform={`translate(${x} ${y}) scale(${b})`} opacity={p}>
      <defs>
        <radialGradient id={`g${x}${y}`}><stop offset="0%" stopColor={color} stopOpacity={0.9} /><stop offset="60%" stopColor={color} stopOpacity={0.45} /><stop offset="100%" stopColor={color} stopOpacity={0} /></radialGradient>
      </defs>
      <ellipse rx={rx} ry={ry} fill={`url(#g${x}${y})`} />
      <ellipse rx={rx * 0.62} ry={ry * 0.62} fill="none" stroke={color} strokeWidth={8} strokeDasharray="18 14" />
    </g>
  );
};

// field-of-view diagram (350°)
const Vision: React.FC<{ cy: number; delay: number }> = ({ cy, delay }) => {
  const f = useCurrentFrame();
  const p = interpolate(f - delay, [0, 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const op = useIn(delay - 6, 12);
  const R = 170, cx = 330;
  const blind = 10; // degrees behind
  const sweep = (360 - blind) * p;
  const start = 90 + blind / 2; // start just after "behind" (pointing down = behind, in screen terms)
  const pt = (deg: number) => [cx + R * Math.cos((deg * Math.PI) / 180), cy + R * Math.sin((deg * Math.PI) / 180)];
  const [x1, y1] = pt(start), [x2, y2] = pt(start + sweep);
  const large = sweep > 180 ? 1 : 0;
  const num = Math.round(350 * p);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 1920, opacity: op }}>
      <svg width={1080} height={1920} style={{ position: "absolute" }}>
        <circle cx={cx} cy={cy} r={R} fill={CARD} stroke={LINE} strokeWidth={3} />
        {sweep > 1 && <path d={`M ${cx} ${cy} L ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`} fill={`${ACC}44`} stroke={ACC} strokeWidth={5} />}
        {/* horse seen from above: body ellipse, head up */}
        <ellipse cx={cx} cy={cy + 14} rx={22} ry={46} fill="#fff" />
        <ellipse cx={cx} cy={cy - 42} rx={13} ry={24} fill="#fff" />
        <text x={cx} y={cy + R + 46} textAnchor="middle" fontFamily={F.head} fontSize={26} fill={MUTED}>▲ алды · ▼ арты</text>
      </svg>
      <div style={{ position: "absolute", left: 560, top: cy - 110, fontFamily: F.black, fontSize: 130, color: ACC, lineHeight: 1 }}>{num}°</div>
      <div style={{ position: "absolute", left: 566, top: cy + 40, fontFamily: F.head, fontSize: 36, color: "#fff", lineHeight: 1.3 }}>тегерегин<br />көрөт</div>
    </div>
  );
};

const Counter: React.FC<{ to: number; delay: number; suffix?: string; size: number; x: number; y: number }> = ({ to, delay, suffix = "", size, x, y }) => {
  const f = useCurrentFrame();
  const p = interpolate(f - delay, [0, 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const op = useIn(delay - 4, 10);
  return <div style={{ position: "absolute", left: x, top: y, fontFamily: F.black, fontSize: size, color: ACC, opacity: op, lineHeight: 1 }}>{Math.round(to * p)}{suffix}</div>;
};

// ---------- scene wrapper ----------
const Scene: React.FC<{ n: number; dur: number; children: React.ReactNode }> = ({ n, dur, children }) => {
  const f = useCurrentFrame();
  const out = interpolate(f, [dur - 8, dur], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <Header n={n} />
      {children}
    </AbsoluteFill>
  );
};

const BODY_FULL: Cam = { cx: 1010, cy: 570, s: 0.7 };
const S = 30; // fps

export const SCENES: { len: number; render: (d: number) => React.ReactNode }[] = [
  // 1 — hook
  { len: 6.0, render: (d) => (
    <Scene n={1} dur={d}>
      <Title parts={["Жылкы", { a: "тик туруп" }, "уктай алат"]} size={96} />
      <Sub text="Муну билесизби? 🤔" y={420} delay={20} size={40} />
      <Stage src={BODY} y={560} h={800} from={{ ...BODY_FULL, s: 0.64 }} to={{ ...BODY_FULL, s: 0.72 }} dur={d}>
        <Path d="M 640 500 L 545 790 L 600 1030" delay={30} />
        <Path d="M 1260 600 L 1210 840 L 1230 1030" delay={36} />
      </Stage>
      <Card x={70} y={1450} w={600} label="БҮГҮН" delay={110}>Жылкынын <A>6</A> өзгөчөлүгү</Card>
    </Scene>
  ) },
  // 2 — eye
  { len: 11.75, render: (d) => (
    <Scene n={2} dur={d}>
      <Title parts={[{ a: "Көзү" }, "— капталында"]} />
      <Sub text="Тегерегин дээрлик түгөл көрөт" y={300} />
      <Stage src={HEAD} y={400} h={620} inset={70} radius={28} from={{ cx: 1000, cy: 330, s: 0.62 }} to={{ cx: 960, cy: 260, s: 0.8 }} dur={d}>
        <Ring x={960} y={176} r={110} delay={30} n={1} />
      </Stage>
      <Vision cy={1300} delay={135} />
      <Card x={70} y={1580} w={940} label="ЭСКЕРТҮҮ" delay={262} accent>Түз артын гана көрбөйт — <A>артынан жакындаба!</A></Card>
    </Scene>
  ) },
  // 3 — teeth
  { len: 8.1, render: (d) => (
    <Scene n={3} dur={d}>
      <Title parts={[{ a: "Тиши" }, "жашын айтат"]} />
      <Stage src={HEAD} y={330} h={640} inset={70} radius={28} from={{ cx: 1180, cy: 720, s: 0.66 }} to={{ cx: 1200, cy: 740, s: 0.78 }} dur={d}>
        <Path d="M 720 525 L 1700 725 L 1700 965 L 735 705 Z" delay={20} dur={30} sw={14} />
      </Stage>
      <Card x={70} y={1030} w={455} label="АЙГЫР" delay={55}><span style={{ fontFamily: F.black, fontSize: 64, color: ACC }}>40–44</span> тиш</Card>
      <Card x={555} y={1030} w={455} label="БЭЭ" delay={72}><span style={{ fontFamily: F.black, fontSize: 64, color: ACC }}>36–40</span> тиш</Card>
      <Sub text="Тишине карап жылкынын жашын билишет" y={1300} delay={176} color="#fff" />
    </Scene>
  ) },
  // 4 — hooves
  { len: 7.75, render: (d) => (
    <Scene n={4} dur={d}>
      <Title parts={[{ a: "Туягы" }, "токтобой өсөт"]} />
      <Stage src={BODY} y={400} h={820} from={{ cx: 960, cy: 700, s: 0.72 }} to={{ cx: 850, cy: 860, s: 0.9 }} dur={d}>
        <Ring x={430} y={1090} r={70} delay={30} n={1} sw={9} />
        <Ring x={630} y={1100} r={70} delay={36} n={2} sw={9} />
        <Ring x={1150} y={1090} r={56} delay={42} n={3} sw={9} />
        <Ring x={1265} y={1100} r={56} delay={48} n={4} sw={9} />
      </Stage>
      <Card x={70} y={1300} w={940} label="ТЫРМАК СЫЯКТУУ" delay={45}>Өмүр бою өсөт — айына <A>≈ 1 см</A></Card>
      <Card x={70} y={1520} w={940} delay={152}>Ошондуктан <A>тазалап, такалап</A> турушат</Card>
    </Scene>
  ) },
  // 5 — heart
  { len: 7.5, render: (d) => (
    <Scene n={5} dur={d}>
      <Title parts={[{ a: "Жүрөгү" }]} />
      <BigNum delay={14}><div style={{ position: "absolute", left: 70, top: 280, fontFamily: F.black, fontSize: 150, color: "#fff", lineHeight: 1 }}>4–5 <span style={{ color: ACC }}>кг</span></div></BigNum>
      <Stage src={BODY} y={480} h={820} from={{ ...BODY_FULL, s: 0.7 }} to={{ cx: 1150, cy: 540, s: 1.05 }} dur={d}>
        <Glow x={1170} y={560} rx={120} ry={110} delay={24} color="#FF3B4E" beat={4} />
      </Stage>
      <Card x={70} y={1380} w={940} label="ЧУРКАГАНДА" delay={128}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 18 }}>мүнөтүнө <span style={{ fontFamily: F.black, fontSize: 80, color: ACC, minWidth: 190 }}><CounterInline to={200} delay={135} />+</span> жолу согот</div>
      </Card>
    </Scene>
  ) },
  // 6 — sleep
  { len: 8.15, render: (d) => (
    <Scene n={6} dur={d}>
      <Title parts={[{ a: "Уйкусу" }, "— тик туруп"]} />
      <Stage src={BODY} y={330} h={800} from={{ ...BODY_FULL, s: 0.68 }} to={{ ...BODY_FULL, s: 0.74 }} dur={d}>
        <Path d="M 640 500 L 545 790 L 600 1030" delay={20} />
        <Path d="M 1260 600 L 1210 840 L 1230 1030" delay={28} />
        <Ring x={545} y={790} r={50} delay={44} sw={8} />
        <Ring x={1210} y={840} r={50} delay={50} sw={8} />
      </Stage>
      <Pill y={1150} delay={112}>🔒 Буттары өзүнөн өзү бекийт</Pill>
      <Card x={70} y={1320} w={455} label="1 · ТИК ТУРУП" delay={176}>жеңил уйку</Card>
      <Card x={555} y={1320} w={455} label="2 · ЖАТЫП" delay={192} accent><A>терең</A> уйку</Card>
    </Scene>
  ) },
  // 7 — stomach
  { len: 6.35, render: (d) => (
    <Scene n={7} dur={d}>
      <Title parts={["Жылкы", { a: "куса албайт" }]} />
      <Sub text="Ашказаны бир гана жакка иштейт" y={300} />
      <Stage src={BODY} y={400} h={820} from={{ ...BODY_FULL, s: 0.7 }} to={{ cx: 960, cy: 520, s: 0.95 }} dur={d}>
        <Glow x={930} y={510} rx={190} ry={130} delay={26} color={ACC} />
      </Stage>
      <Card x={70} y={1340} w={940} label="⚠ ЭСКЕРТҮҮ" delay={85} accent>Бузулган жем ал үчүн <A>өтө коркунучтуу</A></Card>
    </Scene>
  ) },
  // 8 — outro
  { len: 7.35, render: (d) => (
    <Scene n={8} dur={d}>
      <Stage src={BODY} y={190} h={860} from={{ cx: 1010, cy: 540, s: 0.64 }} to={{ cx: 1010, cy: 540, s: 0.68 }} dur={d}>
        <Ring x={1590} y={150} r={60} delay={10} sw={8} />
        <Glow x={1170} y={560} rx={90} ry={80} delay={16} color="#FF3B4E" />
        <Glow x={930} y={510} rx={120} ry={90} delay={22} color={ACC} />
        <Path d="M 640 500 L 545 790 L 600 1030" delay={28} sw={20} />
        <Path d="M 1260 600 L 1210 840 L 1230 1030" delay={32} sw={20} />
      </Stage>
      <Sub text="Элибизде айтылгандай:" y={1080} delay={6} size={40} center />
      <Title parts={["Ат —", "эр", { a: "канаты." }]} y={1150} size={110} delay={12} center />
      <Sub text="Сиздин айылда эң күлүк ат кимдики?" y={1400} delay={62} size={42} center color="#fff" />
      <Pill y={1530} delay={132}>💬 Комментарийге жазыңыз</Pill>
    </Scene>
  ) },
];

const BigNum: React.FC<{ delay: number; children: React.ReactNode }> = ({ delay, children }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - delay, fps, config: { damping: 11, mass: 0.7 } });
  return <div style={{ position: "absolute", inset: 0, transformOrigin: "200px 360px", transform: `scale(${s})` }}>{children}</div>;
};

const CounterInline: React.FC<{ to: number; delay: number }> = ({ to, delay }) => {
  const f = useCurrentFrame();
  const p = interpolate(f - delay, [0, 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  return <>{Math.round(to * p)}</>;
};

export const EXPLAINER_SECONDS = SCENES.reduce((a, s) => a + s.len, 0);

export const Explainer: React.FC = () => {
  let start = 0;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(120% 70% at 50% 45%, #0F1734 0%, ${BG} 70%)` }}>
      {SCENES.map((s, i) => {
        const from = Math.round(start * S);
        start += s.len;
        const dur = Math.round(start * S) - from;
        return <Sequence key={i} from={from} durationInFrames={dur}>{s.render(dur)}</Sequence>;
      })}
    </AbsoluteFill>
  );
};
