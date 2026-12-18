import React from "react";
import { Composition } from "remotion";
import { Montage, Timeline } from "./Montage";
import { Explainer, EXPLAINER_SECONDS } from "./Explainer";

// Props come from work/timeline.json (passed with --props). Size/length come from the timeline itself.
const sample: Timeline = {
  video: "cut.mp4",
  width: 1080,
  height: 1920,
  fps: 30,
  duration: 6,
  accent: "#FFD21F",
  name: "@username",
  events: [
    { type: "text", t: 0.2, d: 2.4, lines: [[{ w: "бул", s: "small" }, { w: "ЖӨНӨКӨЙ", s: "big", accent: true }], [{ w: "монтаж", s: "mid" }]], box: true },
    { type: "pill", t: 2.8, d: 2, text: "Claude Code" },
    { type: "zoom", t: 3, d: 2, scale: 1.12 },
  ],
};

export const Root: React.FC = () => (
  <>
  <Composition id="Explainer" component={Explainer} width={1080} height={1920} fps={30} durationInFrames={Math.round(EXPLAINER_SECONDS * 30)} />
  <Composition
    id="Montage"
    component={Montage}
    defaultProps={sample}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={180}
    calculateMetadata={({ props }) => ({
      width: props.width,
      height: props.height,
      fps: props.fps,
      durationInFrames: Math.max(1, Math.round(props.duration * props.fps)),
    })}
  />
  </>
);
