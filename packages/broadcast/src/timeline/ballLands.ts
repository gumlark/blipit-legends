import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { isAtFence, isOnDirt, isPastFence } from "@blipit/scene3d/field/surface";
import type { BallSegment, Cue, SoundId } from "@blipit/scene3d/timeline/types";

type Flight = Extract<BallSegment, { kind: "flight" }>;
type Heard = Extract<Cue, { kind: "sound" }>;

/** Metres a second against what it hits: hardly to be heard, and as loud as it gets. */
const SPEED = { faintest: 1.5, loudest: 26 } as const;
/** The crack of the bat is at 1. */
const LOUDNESS = { from: 0.15, to: 0.75 } as const;
/** Metres that a ball lying on the ground is off it, with some to spare. */
const LIES = 0.15;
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
  const at = [x, z] as const;
  const [dx, dy, dz] = speedAt(leg, "end");
  const isDown = y - groundHeight(x, z) < LIES;
  // Behind the wall it sinks out of sight, and only its first knock there is heard.
  if (y < groundHeight(x, z) - LIES) return null;
  if (isDown) {
    if (isAtFence([...at], y) && turns(leg, next))
      return { sound: "wall", speed: Math.hypot(dx, dz) };
    return {
      sound: isOnDirt([...at]) || isPastFence([...at]) ? "dirt" : "grass",
      speed: Math.max(0, -dy),
    };
  }
  if (next.kind === "dead") return { sound: "seats", speed: Math.hypot(dx, dy, dz) };
  return isAtFence([...at], y) && turns(leg, next)
    ? { sound: "wall", speed: Math.hypot(dx, dz) }
    : null;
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
    const gain = (LOUDNESS.from + (LOUDNESS.to - LOUDNESS.from) * hard) * clear;
    return [{ t: leg.t1, kind: "sound", sound, at: leg.to, gain }];
  });
};
