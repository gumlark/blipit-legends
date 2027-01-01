import { handPlays, handState } from "../testing/handPlays.testHelper";
import { buildPlayScript } from "../timeline/buildScript";
import type { Stage } from "../timeline/stage";
import { stageAfter } from "../timeline/stage";

export const TV = { pacing: "realistic", enabled: true, deciding: false } as const;

/** How far from the middle of the plate it went by. The edge of the zone is at 1. */
const at = (x: number) => ({
  recorded: {
    flight: { kind: "fastball", speed: 42, arrives: 0.41, spot: { x, y: 0 }, seen: { x, y: 0 } },
  } as const,
});
/** Pitches far from the edge of the zone, close to it, and in between. */
export const events = handPlays(
  handState(),
  { outcome: "called_strike", ...at(0) },
  { outcome: "ball", ...at(1.9) },
  { result: "double", ...at(0.3) },
  // Two strikes, somebody on second.
  { outcome: "called_strike", ...at(0.4) },
  { outcome: "called_strike", ...at(1.1) },
  { outcome: "ball", ...at(0.95) },
  { outcome: "ball", ...at(0.9) },
  { outcome: "ball", ...at(0.85) },
  { result: "strikeout", outcome: "called_strike", ...at(1.4) },
  { result: "walk", ...at(0.6) },
  { result: "fly_out", ...at(0.2) },
);
let stage: Stage | null = null;
export const scripts = events.map((event) => {
  const script = buildPlayScript(event, { stage, pacing: "realistic" });
  stage = stageAfter(script);
  return script;
});
export const strikeout = scripts[8];
