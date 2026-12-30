import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import {
  add,
  axisAngle,
  clamp,
  cross,
  dot,
  normalize,
  perpendicular,
  rotate,
  sub,
} from "@blipit/scene3d/motion/vec";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { handPoint, handTurn } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";

/** A ball that jumps out of a glove. */
export interface Drop {
  by: ActorRole;
  /** When it gets there, and when it is on its own again. */
  t: number;
  until: number;
  /** Toward where the glove is open as the ball gets there. */
  toward: Vec3;
  /** The same as it leaves. */
  after: Vec3;
  /** Where the ball gets there, seen from the pocket, and in how many flights it goes through. */
  ball: Vec3;
  flights: number;
}

/** Seconds before and after the glove over which the ball's way is bent to it. */
const BENDS = 0.5;
/** A ball this close to the ground rolls or bounces there, and stays where it does. */
const LOW = BALL_RADIUS + 0.02;

/** `v` turned the shortest way that brings one direction to another. */
const turnedTo = (v: Vec3, from: Vec3, to: Vec3): Vec3 => {
  const [a, b] = [normalize(from), normalize(to)];
  const axis = normalize(cross(a, b), perpendicular(a));
  return rotate(axisAngle(axis, Math.acos(clamp(dot(a, b), -1, 1))), v);
};

const raised = ([x, y, z]: Vec3): Vec3 => [x, Math.max(BALL_RADIUS, y), z];

type Flight = Extract<BallSegment, { kind: "flight" }>;

/** Where a flight is from `t0` to `t1`, as a flight of its own. */
const partOf = (leg: Flight, t0: number, t1: number): Flight => ({
  ...leg,
  t0,
  t1,
  from: t0 === leg.t0 ? leg.from : flightPosition(leg, t0),
  to: t1 === leg.t1 ? leg.to : flightPosition(leg, t1),
});

/**
 * `off` as it goes away over `seconds`, first slowly, then faster, then slowly again: two parabolas,
 * which a flight can follow exactly. A ball that is moved so turns and slows down nowhere at once.
 */
const fading = (off: number, seconds: number, after: number): number => {
  const gone = clamp(after / seconds, 0, 1);
  return off * (gone < 0.5 ? 1 - 2 * gone ** 2 : 2 * (1 - gone) ** 2);
};

/** These flights, one after the other from or to the glove at `t`, moved by `off` there. */
const bent = (legs: readonly Flight[], t: number, off: Vec3): Flight[] => {
  if (!legs.length) return [];
  const later = legs[0].t0 >= t;
  const ends = legs.map(({ t0, t1 }) => (later ? t1 - t : t - t0));
  // At a bounce it is on the ground, whatever came before, and by then its height is right.
  const bounce = legs.findIndex(({ from, to }) => (later ? to : from)[1] < LOW);
  const inAir = Math.min(BENDS, ends[bounce < 0 ? ends.length - 1 : bounce]);
  const over = Math.min(BENDS, ends[ends.length - 1]);
  const seconds: Vec3 = [over, inAir, over];
  const at = (when: number): Vec3 =>
    [0, 1, 2].map((n) => fading(off[n], seconds[n], Math.abs(when - t))) as unknown as Vec3;
  return legs.flatMap((leg) => {
    const cuts = [over / 2, over, inAir / 2, inAir]
      .flatMap((after) => [t - after, t + after])
      .filter((when) => when > leg.t0 + 1e-6 && when < leg.t1 - 1e-6)
      .sort((a, b) => a - b);
    const times = [leg.t0, ...new Set(cuts), leg.t1];
    return times.slice(1).map((t1, i): Flight => {
      const part = partOf(leg, times[i], t1);
      const middle = Math.abs((part.t0 + t1) / 2 - t);
      const accel = part.accel.map((pull, n) => {
        if (middle >= seconds[n]) return pull;
        return pull + ((middle < seconds[n] / 2 ? -4 : 4) * off[n]) / seconds[n] ** 2;
      }) as unknown as Vec3;
      return {
        ...part,
        from: raised(add(part.from, at(part.t0))),
        to: raised(add(part.to, at(t1))),
        accel,
        ...(i > 0 && { continuation: true }),
      };
    });
  });
};

/**
 * An arm can't always hold the glove exactly as the engine has it. The ball meets the drawn leather
 * just as it met the recorded one. From there on it goes as fast and in the direction that the engine
 * has, only from that place, and comes back to its recorded way little by little.
 */
export const offTheGlove = (
  actors: ReadonlyMap<ActorRole, { track: ActorTrack }>,
  ball: BallSegment[],
  drops: readonly Drop[],
): void => {
  for (const { by, t, until, toward, ball: from, flights: inGlove } of drops) {
    const track = actors.get(by)?.track;
    const first = ball.findIndex((leg) => leg.kind === "flight" && leg.t0 === t);
    const last = first + inGlove - 1;
    const touched = ball[first];
    if (!track || touched?.kind !== "flight" || ball[last]?.t1 !== until) continue;
    const palm = rotate(handTurn(track, t, "glove"), [0, 1, 0]);
    const spot = add(handPoint(track, t, "glove"), turnedTo(from, toward, palm));
    const off = sub(raised(spot), touched.from);
    /** The flights without a break in this direction, from the glove on. */
    const along = (next: number, step: 1 | -1): Flight[] => {
      const found: Flight[] = [];
      for (let i = next; ball[i]?.kind === "flight"; i += step) {
        const leg = ball[i] as Flight;
        const near = found[found.length - 1];
        // Another glove that it jumped out of has its own way through.
        if (drops.some((other) => leg.t0 >= other.t && leg.t1 <= other.until)) break;
        if (near && Math.abs(step > 0 ? leg.t0 - near.t1 : near.t0 - leg.t1) > 1e-6) break;
        found.push(leg);
        if (Math.abs((step > 0 ? leg.t1 : leg.t0) - (step > 0 ? until : t)) >= BENDS) break;
      }
      return found;
    };
    const after = along(last + 1, 1);
    const before = along(first - 1, -1);
    const inside = ball.slice(first, last + 1).map((leg): BallSegment => {
      if (leg.kind !== "flight") return leg;
      return { ...leg, from: raised(add(leg.from, off)), to: raised(add(leg.to, off)) };
    });
    ball.splice(
      first - before.length,
      before.length + inside.length + after.length,
      ...bent(before, t, off).sort((a, b) => a.t0 - b.t0),
      ...inside,
      ...bent(after, until, off),
    );
  }
};
