import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { isAtFence, isFair, isOnDirt, isPastFence } from "@blipit/scene3d/field/surface";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import type { BallSegment, Cue, SoundId } from "@blipit/scene3d/timeline/types";

type Flight = Extract<BallSegment, { kind: "flight" }>;
type Heard = Extract<Cue, { kind: "sound" }>;

/** Metres a second against what it hits: hardly to be heard, and as loud as it gets. */
const SPEED = { faintest: 1.5, loudest: 26 } as const;
/** The crack of the bat is at 1. */
const LOUDNESS = { from: 0.03, to: 0.75 } as const;
/** Metres that a ball lying on the ground is off it, with some to spare. */
const LIES = 0.15;
/** Metres a second along the ground at which no ball stops by itself. */
const STILL_FAST = 5;
/** Metres from the wall beside the field: close enough to be stopped by it, and still on its dirt. */
const BESIDE_WALL = { stops: 3, dirt: 4.6 } as const;
/** Somebody up there mostly gets a hand on it first. */
const IN_THE_SEATS = 0.6;
/** Seconds after the crack from which on it is heard in full: a thud before that makes it hollow. */
const CLEAR_OF_CRACK = 0.4;

const LANDINGS: ReadonlySet<SoundId> = new Set(["grass", "dirt", "wall", "seats"]);
/** Whether this is the sound of a ball coming down. */
export const isLanding = (cue: Cue): boolean => cue.kind === "sound" && LANDINGS.has(cue.sound);

const speedAt = ({ from, to, accel, t0, t1 }: Flight, end: "start" | "end"): Vec3 => {
  const long = Math.max(1e-6, t1 - t0);
  const half = ((end === "end" ? 1 : -1) * long) / 2;
  const along = (n: 0 | 1 | 2) => (to[n] - from[n]) / long + accel[n] * half;
  return [along(0), along(1), along(2)];
};

/** What it hits at the end of a stretch, and how fast. Null in midair and in a glove. */
const hits = (
  leg: Flight,
  next: BallSegment | undefined,
): { sound: SoundId; speed: number } | null => {
  if (!next || next.kind === "held") return null;
  if (next.kind === "flight" && next.continuation) return null;
  const [x, y, z] = leg.to;
  const at: GroundPoint = [x, z];
  const [dx, dy, dz] = speedAt(leg, "end");
  const up = y - groundHeight(x, z);
  // Behind the wall it sinks out of sight, and only its first knock there is heard.
  if (up < -LIES) return null;
  const isDown = up < LIES;
  const along = Math.hypot(dx, dz);
  if (isPastFence(at)) return { sound: isDown ? "dirt" : "seats", speed: Math.hypot(along, dy) };
  if (isAtFence(at, y) && turns(leg, next)) return { sound: "wall", speed: along };
  if (isDown) {
    // Only a wall stops a fast one that dead, in front of the seats beside the field.
    const toWall = isFair(at) ? Infinity : distanceToWall(x, z);
    if (next.kind === "dead" && toWall < BESIDE_WALL.stops && along > STILL_FAST)
      return { sound: "wall", speed: along };
    const isDirt = isOnDirt(at) || toWall < BESIDE_WALL.dirt;
    return { sound: isDirt ? "dirt" : "grass", speed: Math.max(0, -dy) };
  }
  return next.kind === "dead" ? { sound: "seats", speed: Math.hypot(along, dy) } : null;
};

/** Whether it comes back or goes off to the side from here. No bounce off the ground does that. */
const turns = (leg: Flight, next: BallSegment): boolean => {
  if (next.kind !== "flight") return false;
  const [inX, , inZ] = speedAt(leg, "end");
  const [outX, , outZ] = speedAt(next, "start");
  return inX * outX + inZ * outZ < 0.7 * Math.hypot(inX, inZ) * Math.hypot(outX, outZ);
};

/**
 * What is heard of a ball after the bat hit it at `hitAt`: every bounce on the grass or the dirt,
 * the wall and the seats, louder the harder it hits. It ends when somebody has the ball.
 */
export const ballLands = (ball: readonly BallSegment[], hitAt: number): Heard[] => {
  const flown = ball.filter(({ t0 }) => t0 >= hitAt - 0.01);
  const until = flown.findIndex(({ kind }) => kind === "held");
  const free = until < 0 ? flown : flown.slice(0, until + 1);
  return free.flatMap((leg, i): Heard[] => {
    if (leg.kind !== "flight") return [];
    const hit = hits(leg, free[i + 1]);
    if (!hit || hit.speed < SPEED.faintest) return [];
    const { sound, speed } = hit;
    const hard = Math.min(1, (speed - SPEED.faintest) / (SPEED.loudest - SPEED.faintest));
    const clear = Math.min(1, Math.max(0.15, (leg.t1 - hitAt) / CLEAR_OF_CRACK));
    const gain =
      (LOUDNESS.from + (LOUDNESS.to - LOUDNESS.from) * hard ** 1.3) *
      clear *
      (sound === "seats" ? IN_THE_SEATS : 1);
    return [{ t: leg.t1, kind: "sound", sound, at: leg.to, gain }];
  });
};
