import { isLanding } from "@blipit/broadcast/timeline/ballLands";
import { LANDS } from "@blipit/broadcast/timeline/intoBigNet";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS, GRAVITY } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { turnFromNet } from "@blipit/scene3d/timeline/ballTurn";
import type { BallSegment, BigNetTouch, Cue } from "@blipit/scene3d/timeline/types";

import { bouncesOn } from "./bouncesOn";

type Flight = Extract<BallSegment, { kind: "flight" }>;

/** Pictures a second in which a ball is written down that the net let fall. */
const RATE = 60;
/** Seconds after which it surely lies still. */
const LONGEST = 10;
/** Metres between two pictures of a ball that lies still. */
const STILL = 1e-4;
/** Metres in front of the wall under the net at which a ball comes down that was behind it. */
const CLEARS = 0.15;

/** The big net behind home, for a ball that got there. The cage and the screen stop most of them. */
export const netBehind = (script: PlayScript, isStopped: boolean): BigNetTouch | null => {
  if (!script.inNet || isStopped) return null;
  // In a game the catcher soon holds another ball. Here nobody does.
  const { until: _, ...touch } = script.inNet;
  return touch;
};

/**
 * The rest of the way for a ball that the net let go of, where the net wasn't worked out any further:
 * it falls, hops and rolls by itself. The net has it on the field's side by the time it is down.
 */
const fallsOn = (last: Flight, way: Vec3): BallSegment[] => {
  const { t0, t1, from, to } = last;
  const speed = to.map((v, k) => (v - from[k]!) / (t1 - t0)) as unknown as Vec3;
  const into = speed[0] * way[0] + speed[2] * way[2];
  const high = Math.max(0, to[1] - BALL_RADIUS - groundHeight(to[0], to[2]));
  const lasts = (speed[1] + Math.sqrt(speed[1] ** 2 + 2 * GRAVITY * high)) / GRAVITY;
  const behind = CLEARS - distanceToWall(to[0], to[2]);
  const back = behind > 0 ? Math.max(0, -into, behind / Math.max(0.05, lasts)) : Math.max(0, -into);
  const leaves = speed.map((v, k) => (k === 1 ? v : v - way[k]! * (into + back)));
  return bouncesOn({
    ...last,
    from: to.map((v, k) => v - leaves[k]! * (t1 - t0)) as unknown as Vec3,
  });
};

/** The landing is heard when this ball comes down, and not when the one of the rules does. */
const landsLater = (cues: Cue[], ball: readonly BallSegment[], met: number): Cue[] => {
  const said = cues.find((cue) => cue.t > met && isLanding(cue));
  const down = ball.find((leg): leg is Flight => leg.kind === "flight" && leg.to[1] < LANDS);
  const others = cues.filter((cue) => cue.t <= met || !isLanding(cue));
  if (said?.kind !== "sound" || !down) return others;
  return [...others, { ...said, t: down.t1, at: down.to }].sort((a, b) => a.t - b.t);
};

/**
 * The same play with the way down from the net written into the ball, so that the ball can go on by
 * the clock of the next pitch, when the net has forgotten it.
 */
export const outOfBigNet = (script: PlayScript): PlayScript => {
  const { inNet } = script;
  if (!inNet?.falls) return script;
  const { t: met, falls, turns, way } = inNet;
  const known = inNet.known?.() ?? Infinity;
  const isWhole = known > LONGEST;
  const steps = Math.max(1, Math.floor(Math.min(LONGEST, known) * RATE));
  const places = Array.from({ length: steps + 1 }, (_, i): Vec3 => falls(i / RATE));
  const moves = (i: number) =>
    Math.hypot(...places[i]!.map((v, k) => v - places[i - 1]![k]!)) > STILL;
  let last = steps;
  while (isWhole && last > 1 && !moves(last)) last--;
  /** As the net has turned it by then. */
  const turnedAt = (t: number) => {
    const turned = turnFromNet(script, t + 1e-6)?.turn;
    return turned && { turned };
  };
  const down = places.slice(0, last).map((from, i): Flight => {
    const [t0, t1] = [met + i / RATE, met + (i + 1) / RATE];
    const spin = turns?.((i + 0.5) / RATE).spin;
    return { t0, t1, kind: "flight", from, to: places[i + 1]!, accel: [0, 0, 0], continuation: i > 0, ...(spin && { spin }), ...turnedAt(t0) }; // prettier-ignore
  });
  const lies = met + last / RATE;
  const before = script.ball
    .filter(({ t0 }) => t0 < met)
    .map((segment): BallSegment => {
      if (segment.t1 <= met) return segment;
      return segment.kind === "flight"
        ? { ...segment, t1: met, to: places[0]! }
        : { ...segment, t1: met };
    });
  const still: BallSegment = { t0: lies, t1: lies + 60, kind: "dead", at: places[last]!, ...turnedAt(lies) }; // prettier-ignore
  const rest = isWhole ? [still] : fallsOn(down.at(-1)!, way);
  const ball = [...before, ...down, ...rest];
  return { ...script, ball, inNet: null, cues: landsLater(script.cues, [...down, ...rest], met) };
};
