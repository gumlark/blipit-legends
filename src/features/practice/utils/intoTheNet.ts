import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { NET, netBetween, type NetHit } from "@blipit/scene3d/field/practiceNets";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { BallSegment } from "@blipit/scene3d/timeline/types";

export interface Stop extends NetHit {
  t: number;
}

const STEP = 1 / 240;
/** Seconds in which a ball gets to a net if it ever does. */
const LONGEST = 2.5;
const G = 9.8;
const GRAVITY: Vec3 = [0, -G, 0];
const GROUND = 0.04;
/** Metres a second with which the net hands a ball back, so that it drops in front. */
const HANDS_BACK = 1.6;
/** What is left of its speed once a ball has bounced off padding or a pole. */
const KEEPS = { back: 0.3, along: 0.55 } as const;

const fall = (t0: number, from: Vec3, speed: Vec3): Extract<BallSegment, { kind: "flight" }> => {
  const high = Math.max(0, from[1] - GROUND);
  const lasts = Math.max(0.01, (speed[1] + Math.sqrt(speed[1] ** 2 + 2 * G * high)) / G);
  const to: Vec3 = [from[0] + speed[0] * lasts, GROUND, from[2] + speed[2] * lasts];
  return { t0, t1: t0 + lasts, kind: "flight", from, to, accel: GRAVITY };
};

const firstNet = (
  script: PlayScript,
  after: number,
  arm: "L" | "R",
): (Stop & { speed: Vec3 }) | null => {
  let was = sampleBall(script, after);
  for (let t = after + STEP; was && t < after + LONGEST; t += STEP) {
    const is = sampleBall(script, t);
    if (!is) return null;
    const hit = netBetween(was, is, arm);
    const speed: Vec3 = [(is[0] - was[0]) / STEP, (is[1] - was[1]) / STEP, (is[2] - was[2]) / STEP];
    if (hit) return { ...hit, t, speed };
    was = is;
  }
  return null;
};

/** The ball from `after` on, stopped by the pitcher's screen or the cage if one is in its way. */
export const intoTheNet = (
  script: PlayScript,
  { after, arm }: { after: number; arm: "L" | "R" },
): { ball: BallSegment[]; stop: Stop | null } => {
  const found = firstNet(script, after, arm);
  if (!found) return { ball: script.ball, stop: null };
  const { speed, ...stop } = found;
  const { t, at, way, isFrame } = stop;
  const before = script.ball.flatMap((segment): BallSegment[] => {
    if (segment.t0 >= t) return [];
    if (segment.t1 <= t) return [segment];
    return segment.kind === "flight" ? [{ ...segment, t1: t, to: at }] : [{ ...segment, t1: t }];
  });
  const back = (v: number, i: number) => (way[i] ? -v * KEEPS.back : v * KEEPS.along);
  const deepest = at.map((v, i) => v + way[i]! * NET.depth) as unknown as Vec3;
  const drop = isFrame
    ? fall(t, at, speed.map(back) as unknown as Vec3)
    : fall(t + NET.gives, deepest, way.map((v) => -v * HANDS_BACK) as unknown as Vec3);
  const given: BallSegment[] = isFrame
    ? []
    : [{ t0: t, t1: drop.t0, kind: "flight", from: at, to: deepest, accel: [0, 0, 0] }];
  return {
    ball: [
      ...before,
      ...given,
      drop,
      { t0: drop.t1, t1: script.duration + 60, kind: "dead", at: drop.to },
    ],
    stop,
  };
};
