import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS, GRAVITY } from "@blipit/scene3d/field/geometry";
import {
  bigNetBetween,
  netFree,
  netHolds,
  netPlaceOf,
  netPushed,
  spinLeft,
} from "@blipit/scene3d/renderer/ballpark/bigNet";
import { flight, flightPosition, flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import { flightSpin } from "@blipit/scene3d/timeline/ballTurn";
import type { BallSegment, BigNetTouch, Cue } from "@blipit/scene3d/timeline/types";

import { isLanding } from "./ballLands";
import type { PlayScript } from "./playScript";

type Flight = Extract<BallSegment, { kind: "flight" }>;

const plus = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const length = (a: Vec3): number => Math.hypot(...a);
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Metres between two looks at where the ball has got to. */
const STEP = 0.5;

/**
 * Where a flight that knows nothing of the net would go through it, or also through the wall that it
 * stands on.
 */
export const throughNet = (leg: Flight, orWall = false): BigNetTouch | null => {
  const long = Math.hypot(leg.to[0] - leg.from[0], leg.to[2] - leg.from[2]);
  const looks = Math.max(1, Math.ceil(long / STEP));
  let was = leg.from;
  for (let n = 1; n <= looks; n++) {
    const t = leg.t0 + ((leg.t1 - leg.t0) * n) / looks;
    const is = flightPosition(leg, t);
    const hit = bigNetBetween(was, is, orWall);
    if (hit) {
      const met = t - ((leg.t1 - leg.t0) / looks) * (1 - hit.share);
      return { t: met, at: hit.at, way: hit.way, speed: dot(flightVelocity(leg, met), hit.way) };
    }
    was = is;
  }
  return null;
};

/** What the net leaves of a ball: metres a second back toward the field, and a share of the rest. */
const LEAVES = { back: 2.4, along: 0.3 };
/** Seconds that it rolls on for after it dropped. */
const ROLLS = 0.7;

/** The way down from the net, for a flight that knows nothing of it. */
export const dropFromNet = (leg: Flight, { t, at, way }: BigNetTouch): BallSegment[] => {
  const speed = flightVelocity(leg, t);
  const along = plus(speed, way, -dot(speed, way));
  const leaves = plus([along[0] * LEAVES.along, along[1] * LEAVES.along, along[2] * LEAVES.along], way, -LEAVES.back); // prettier-ignore
  const high = Math.max(0, at[1] - BALL_RADIUS);
  const lasts = (leaves[1] + Math.sqrt(leaves[1] ** 2 + 2 * GRAVITY * high)) / GRAVITY;
  const flat: Vec3 = [leaves[0], 0, leaves[2]];
  const down = plus([at[0], BALL_RADIUS, at[2]], flat, lasts);
  const rest = plus(down, flat, ROLLS / 2);
  const lands = t + lasts;
  return [
    flight(t, lands, at, down),
    { t0: lands, t1: lands + ROLLS, kind: "roll", from: down, to: rest },
  ];
};

/** Metres a second. A slower ball does not move the net. */
const SLOWEST = 3;

/** Where the ball flies into the net and is stopped. After a foul, whoever holds a ball has a new one. */
export const stoppedByNet = (ball: readonly BallSegment[], isFoul = false): BigNetTouch | null => {
  for (let i = 0; i < ball.length - 1; i++) {
    const [leg, next] = [ball[i], ball[i + 1]];
    if (leg.kind !== "flight" || next.kind !== "flight" || next.t0 - leg.t1 > 1e-3) continue;
    const speed = flightVelocity(leg, leg.t1);
    // The engine writes down where the ball is 50 times a second: it can be on its way still.
    const dt = Math.max(0.02, Math.min(0.04, next.t1 - next.t0));
    const hit = bigNetBetween(plus(leg.to, speed, -0.002), plus(leg.to, speed, dt));
    if (!hit) continue;
    const into = dot(speed, hit.way);
    const is = flightPosition(next, leg.t1 + dt);
    if (into < SLOWEST || dot(plus(is, hit.at, -1), hit.way) > 0) continue;
    const t = Math.max(leg.t1, leg.t1 - 0.002 + (dt + 0.002) * hit.share);
    // A ball that is still in play goes where the engine says.
    const held = ball.slice(i + 1).find(({ kind }) => kind === "held");
    const touch = { t, at: hit.at, way: hit.way, speed: into, spin: flightSpin(leg) };
    if (held && !isFoul) return touch;
    return { ...touch, velocity: speed, ...(held && { until: held.t0 }) };
  }
  return null;
};

/** Pictures a second in which the ball is followed into the net and out of it. */
const RATE = 120;

/**
 * Takes the ball along with the net that gives way. The engine's net stands still, and the ball is
 * back on the engine's way as soon as the net has thrown it off.
 */
export const pocketed = (ball: BallSegment[], touch: BigNetTouch): BallSegment[] => {
  const { t: t0, at, way, speed } = touch;
  const t1 = t0 + netHolds(speed);
  const last = ball.findIndex((s) => s.t0 <= t1 && s.t1 >= t1);
  const place = (t: number): Vec3 | null => {
    const s = ball.find((b) => b.t0 <= t && b.t1 >= t);
    if (!s || s.kind === "held") return null;
    if (s.kind === "dead") return s.at;
    if (s.kind === "flight") return flightPosition(s, t);
    const k = (t - s.t0) / Math.max(1e-6, s.t1 - s.t0);
    return s.from.map((v, n) => v + (s.to[n] - v) * k) as unknown as Vec3;
  };
  const end = place(t1);
  // Somebody took it off the net.
  if (last < 0 || !end) return ball;
  const before = ball.flatMap((s): BallSegment[] => {
    if (s.t0 >= t0 - 1e-6) return [];
    if (s.t1 <= t0 || s.kind !== "flight") return [s];
    return [{ ...s, t1: t0, to: flightPosition(s, t0) }];
  });
  const steps = Math.ceil((t1 - t0) * RATE);
  const surface = plus(at, way, -BALL_RADIUS);
  const free = netFree(at[1], netPlaceOf(at).foot);
  const keys = Array.from({ length: steps + 1 }, (_, i) => {
    const t = t0 + ((t1 - t0) * i) / steps;
    const engine = place(t) ?? end;
    const k = i / steps;
    // From the face of the net, wherever that is by now, back to where the engine has the ball.
    const net = plus(surface, way, free * netPushed(speed, t - t0));
    // The pocket holds it sideways and up and down as well: it slides out only as the net lets go.
    return { t, at: plus(net, plus(engine, net, -1), k ** 3) };
  });
  const lead = before[before.length - 1];
  if (lead?.kind === "flight") {
    // It was on its way still when the engine last wrote it down.
    before[before.length - 1] = { ...lead, t1: t0, to: keys[0].at };
  }
  const goesOn = ball[last];
  // The cords rub off its spin, down to what the engine lets it leave with.
  const came = touch.spin ?? [0, 0, 0];
  const leaves: Vec3 = (goesOn.kind === "flight" && goesOn.spin) || [0, 0, 0];
  let kept = 1;
  const inside = keys.slice(1).map((key, i): BallSegment => {
    const from = keys[i];
    const into = dot(plus(key.at, from.at, -1), way) / (key.t - from.t);
    kept = Math.min(kept, spinLeft(length(came), speed - into));
    const spin = plus(leaves, plus(came, leaves, -1), kept);
    return { t0: from.t, t1: key.t, kind: "flight", from: from.at, to: key.at, accel: [0, 0, 0], spin, continuation: i > 0 }; // prettier-ignore
  });
  const rest = ball.flatMap((s): BallSegment[] => {
    if (s.t1 <= t1) return [];
    if (s.t0 >= t1) return [s];
    if (s.kind === "flight") return [{ ...s, t0: t1, from: end, spin: leaves }];
    return s.kind === "roll" ? [{ ...s, t0: t1, from: end }] : [{ ...s, t0: t1 }];
  });
  return [...before, ...inside, ...rest];
};

type Netted = Pick<PlayScript, "cues" | "inNet">;

/** Whether the script says when this is heard, which it can't of a ball that the net itself lets fall. */
export const isOnTime = (cue: Cue, { inNet }: Netted): boolean =>
  !inNet?.falls || cue.t <= inNet.t || !isLanding(cue);

/** Metres above the ground at which it is heard to land. */
export const LANDS = BALL_RADIUS + 0.03;

/** The landing of a ball that the net itself let fall, once it has come down by `time`. */
export const thudFromNet = ({ cues, inNet }: Netted, time: number): Cue | null => {
  const falls = inNet?.falls;
  if (!falls || time <= inNet.t || falls(time - inNet.t)[1] > LANDS) return null;
  const said = cues.find((cue) => cue.t > inNet.t && isLanding(cue));
  if (said?.kind !== "sound") return null;
  let since = 0;
  while (since < time - inNet.t && falls(since)[1] > LANDS) since += 1 / RATE;
  return { ...said, t: Math.min(time, inNet.t + since), at: falls(since) };
};
