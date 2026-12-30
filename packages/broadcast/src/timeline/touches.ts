import type { Launch, PitchFlight, Triple } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { BallSegment, Cue, SoundId, Touch } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";

import { recordedPitchOf } from "./recordedPitch";

type Flight = Extract<BallSegment, { kind: "flight" }>;
type Way = readonly [x: number, y: number, z: number];

const BALL_RADIUS = 0.0368;
/** Metres from the knob of a bat to its liveliest spot, and to the point that it turns about. */
const BAT = { sweet: 0.7076, pivot: 0.0165 };
/** Metres a second: a smaller change isn't a blow. */
const LEAST = 0.5;
const GROUND: Way = [0, 1, 0];

/** Seconds that a sound may be off the end of the ball's way to it, and metres. */
const SAME = { seconds: 0.012, metres: 1.5 };

const dot = (a: Way, b: Way) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Way, b: Way): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const long = (a: Way) => Math.sqrt(dot(a, a));

export const speedAt = ({ from, to, accel, t0, t1 }: Flight, end: "start" | "end"): Vec3 => {
  const seconds = Math.max(1e-6, t1 - t0);
  const half = ((end === "end" ? 1 : -1) * seconds) / 2;
  const along = (n: 0 | 1 | 2) => (to[n] - from[n]) / seconds + accel[n] * half;
  return [along(0), along(1), along(2)];
};

/** A ball that comes in at `velocity`, seen from what it hits. `normal` points out of that. */
const touchOn = (velocity: Way, normal: Way, spin: Way = [0, 0, 0]): Touch => {
  const into = -dot(velocity, normal);
  // The side of the ball that touches also turns.
  const [x, y, z] = normal;
  const [sx, sy, sz] = spin;
  const turning: Way = [sy * z - sz * y, sz * x - sx * z, sx * y - sy * x];
  const across = ([0, 1, 2] as const).map(
    (i) => velocity[i] + into * normal[i] - BALL_RADIUS * turning[i],
  ) as [number, number, number];
  return { speed: Math.max(0, into), slip: long(across) };
};

/** A ball that comes down on level ground. */
export const onGround = (leg: Flight): Touch => touchOn(speedAt(leg, "end"), GROUND, leg.spin);

/** Whatever pushes a ball pushes it away from itself: the change of its speed says which way. */
export const offSomething = (leg: Flight, next: Flight | undefined): Touch => {
  const before = speedAt(leg, "end");
  const push = minus(next ? speedAt(next, "start") : [0, 0, 0], before);
  const size = long(push);
  if (size < LEAST) return { speed: 0, slip: long(before) };
  const [x, y, z] = push;
  return touchOn(before, [x / size, y / size, z / size], leg.spin);
};

/** A ball that something soft takes in, whichever way it comes. */
export const takenIn = (leg: Flight): Touch => ({ speed: long(speedAt(leg, "end")), slip: 0 });

/** The bat as the engine measured it when it met the ball. Undefined for older games. */
export const onBat = (
  flight: Pick<PitchFlight, "velocity" | "spin">,
  launch: Launch | null,
): Touch | undefined => {
  const bat = launch?.bat;
  if (!bat || !flight.velocity) return undefined;
  const { normal, surfaceVelocity, point, pivot, direction } = bat;
  const closing = minus(flight.velocity as Triple, surfaceVelocity);
  return {
    ...touchOn(closing, normal, flight.spin),
    out: launch.speed,
    off: BAT.pivot + dot(minus(point, pivot), direction) - BAT.sweet,
  };
};

const ON_THE_BAT: ReadonlySet<SoundId> = new Set(["bat_solid", "bat_weak", "bat_foul"]);
const INTO_LEATHER: ReadonlySet<SoundId> = new Set(["glove_pop", "glove_catch"]);
const ON_A_PLAYER: ReadonlySet<SoundId> = new Set(["mask", "helmet", "body", "chest", "shin"]);

/**
 * Tells every sound of a play how the two things met. It comes from the ball's own way and from the
 * bat that the engine measured, so nothing has to be kept for it and older games have it too.
 */
export const withTouches = (
  cues: readonly Cue[],
  { event, balls }: { event: PlayEvent; balls: readonly (readonly BallSegment[])[] },
): Cue[] => {
  const recorded = recordedPitchOf(event);
  const touchOf = ({ sound, t, at }: Extract<Cue, { kind: "sound" }>): Touch | undefined => {
    if (ON_THE_BAT.has(sound))
      return recorded ? onBat(recorded.flight, recorded.launch) : undefined;
    const isLeather = INTO_LEATHER.has(sound);
    if (!isLeather && !ON_A_PLAYER.has(sound)) return undefined;
    for (const ball of balls) {
      const i = ball.findIndex(
        (s) =>
          s.kind === "flight" &&
          Math.abs(s.t1 - t) < SAME.seconds &&
          long(minus(s.to, at)) < SAME.metres,
      );
      const [leg, next] = [ball[i], ball[i + 1]];
      if (leg?.kind !== "flight") continue;
      const off = next?.kind === "flight" ? offSomething(leg, next) : takenIn(leg);
      return isLeather && off.speed < LEAST ? takenIn(leg) : off;
    }
    return undefined;
  };
  return cues.map((cue) => {
    if (cue.kind !== "sound" || cue.touch) return cue;
    const touch = touchOf(cue);
    return touch ? { ...cue, touch } : cue;
  });
};
