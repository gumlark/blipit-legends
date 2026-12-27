import type { Bag, BallPath, FielderNow, GroundSpot, LivePlay, RunnerNow } from "../contract";
import { BAG_AT, ballAt, distance, LEG, onPath, REACH, TICKS } from "../physics";
import { forcedTo, TOUCH } from "./live";

/** All fractions are local to the present tick. Neither clocks nor interim touches enter saves. */
export interface Arrival {
  runner: RunnerNow;
  bag: Bag;
  from: number;
  when: number;
}

export interface FieldClock {
  previous: Map<FielderNow, GroundSpot>;
  arrivals: Arrival[];
  possession: number;
}

/** Only snapshot the field on ticks that can include an arrival or first bounce. */
export const fieldClock = (play: LivePlay): FieldClock | undefined => {
  const { ball, tick } = play;
  if (ball.mode !== "held" && ball.path.leaves && tick >= ball.path.leaves.tick) return;
  const lands = ball.mode === "batted" ? ball.path.startTick + ball.path.lands : Infinity;
  if (
    !(lands > tick - 1 && lands <= tick) &&
    !play.runners.some(
      (r) =>
        r.done === null &&
        !r.mustReturn &&
        r.along + Math.max(r.pace, r.speed) / TICKS >= (r.touched + 1) * LEG,
    )
  )
    return;
  return { previous: new Map(), arrivals: [], possession: 0 };
};

const interpolate = (a: GroundSpot, b: GroundSpot, t: number): GroundSpot => [
  a[0] + t * (b[0] - a[0]),
  a[1] + t * (b[1] - a[1]),
];

/** Once a receiver has been selected, find when the ball entered and stayed in reach.
 * Break the search at trajectory vertices. Within each segment the glove and ball move
 * linearly and their intersection with the allowed reach is a single interval. */
export const reception = (
  path: BallPath,
  tick: number,
  receiver: FielderNow,
  from: GroundSpot,
  reach: number,
  top: number,
  throwTarget: GroundSpot | null,
): number => {
  const last = tick - path.startTick;
  if (last <= 6 || receiver.busyUntil >= tick) return 1;
  const close = (t: number) => {
    const ball = ballAt(path, tick - 1 + t);
    const at: GroundSpot = [ball.x, ball.z];
    return (
      ball.height <= top &&
      distance(at, interpolate(from, [receiver.x, receiver.z], t)) <= reach &&
      (!throwTarget || last - 1 + t > path.lands || distance(at, throwTarget) <= 4)
    );
  };
  let hi = 1,
    lo = 0;
  for (let i = path.points.length - 1; i >= 0; i--) {
    const t = path.points[i]![0] - (last - 1);
    if (t >= 1) continue;
    if (t <= 0) break;
    if (!close(t)) {
      lo = t;
      break;
    }
    hi = t;
  }
  if (close(lo)) return lo;
  for (let i = 0; i < 40; i++) {
    const middle = (lo + hi) / 2;
    if (close(middle)) hi = middle;
    else lo = middle;
  }
  return hi;
};

/** Earliest contact between two moving ground points, in fractions of their shared interval. */
const enters = (
  a: GroundSpot,
  b: GroundSpot,
  from: GroundSpot,
  to: GroundSpot,
  radius: number,
): number => {
  const x = a[0] - from[0],
    z = a[1] - from[1];
  const dx = b[0] - to[0] - x,
    dz = b[1] - to[1] - z;
  const c = x * x + z * z - radius * radius;
  if (c <= 0) return 0;
  const d = x * dx + z * dz;
  const length = dx * dx + dz * dz;
  const discriminant = d * d - length * c;
  if (d >= 0 || discriminant < 0) return Infinity;
  return (-d - Math.sqrt(discriminant)) / length;
};

/** Test the force and the tag before committing an otherwise simultaneous runner touch. */
export const beatenToBag = (play: LivePlay, clock: FieldClock, arrival: Arrival) => {
  if (play.ball.mode !== "held" || arrival.when <= 0) return null;
  const { runner, bag, from, when } = arrival;
  const { by, since } = play.ball;
  const holder = play.fielders.find((f) => f.id === by)!;
  const previous = clock.previous.get(holder)!;
  const end: GroundSpot = [holder.x, holder.z];
  const at = BAG_AT[bag];
  const forced = forcedTo(play, runner) === bag;
  const foot = Math.max(clock.possession, enters(previous, end, at, at, TOUCH));
  // A foot that left before the transfer cannot complete a force.
  const force =
    forced && foot <= 1 && distance(interpolate(previous, end, foot), at) <= TOUCH + 1e-10
      ? foot
      : Infinity;
  // Retain the existing delay to make a tag after securing the ball.
  const tag =
    play.tick - since > 4
      ? when *
        enters(previous, interpolate(previous, end, when), onPath(from), at, REACH.standing.reach)
      : Infinity;
  const first = Math.min(force, tag);
  if (!(first < when - 1e-10)) return null;
  return {
    when: first,
    how: forced ? ("force" as const) : ("tag" as const),
    at: force <= tag ? bag : null,
  };
};
