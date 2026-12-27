import type { Bag, BallPath, FielderNow, GroundSpot, LivePlay, RunnerNow } from "../contract";
import { BAG_AT, ballAt, distance, isOnBag, LEG, onPath, REACH, TICKS } from "../physics";
import { forcedTo, TOUCH } from "./live";

/** All fractions are local to the present tick. Neither clocks nor interim touches enter saves. */
export interface Arrival {
  runner: RunnerNow;
  bag: Bag;
  when: number;
  returning: boolean;
}

export interface FieldClock {
  previous: Map<FielderNow, GroundSpot>;
  starts: Map<RunnerNow, number>;
  arrivals: Arrival[];
  possession: number;
}

/** Sweep every held tick. A new receiver cannot tag immediately, but can
 * beat a runner to a force or retouch and can catch before a first hop. */
export const fieldClock = (play: LivePlay): FieldClock | undefined => {
  const { ball, tick } = play;
  if (ball.mode !== "held") {
    if (ball.path.leaves && tick >= ball.path.leaves.tick) return;
    const lands = ball.mode === "batted" ? ball.path.startTick + ball.path.lands : Infinity;
    // Even if the runner is still well short, a receiver can secure the
    // throw with a foot on the bag and step away before the sample ends.
    let nearBag = false;
    if (ball.mode === "thrown" && typeof ball.to === "number") {
      const at = ballAt(ball.path, tick);
      nearBag = distance([at.x, at.z], BAG_AT[ball.to]) <= 4;
    }
    if (
      !nearBag &&
      !(lands > tick - 1 && lands <= tick) &&
      !play.runners.some(
        (r) =>
          r.done === null &&
          Math.abs(r.along - Math.round(r.along / LEG) * LEG) <=
            Math.max(Math.abs(r.pace), r.speed) / TICKS,
      )
    )
      return;
  }
  return { previous: new Map(), starts: new Map(), arrivals: [], possession: 0 };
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
      (!throwTarget ||
        last - 1 + t > (path.arrives ?? path.lands) ||
        distance(at, throwTarget) <= 4)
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

type Contact =
  | Arrival
  | {
      runner: RunnerNow;
      when: number;
      along: number;
      at: Bag | null;
      how: "tag" | "force" | "doubledOff";
    };

/** Order the contacts, not just the runners' arrivals. A tag between bags can
 * remove a force elsewhere, and returning to a bag protects against a tag. */
export const contacts = (play: LivePlay, clock: FieldClock): Contact[] => {
  const events: Contact[] = [...clock.arrivals];
  if (play.ball.mode !== "held") return events.sort((a, b) => a.when - b.when);
  const { by, since } = play.ball;
  const holder = play.fielders.find((f) => f.id === by)!;
  const previous = clock.previous.get(holder)!;
  const end: GroundSpot = [holder.x, holder.z];
  for (const [runner, from] of clock.starts) {
    if (runner.done !== null) continue;
    const arrival = clock.arrivals.find((a) => a.runner === runner);
    const until = arrival?.when ?? 1;
    if (until <= 0) continue;
    const change = runner.along - from;
    // Contact at the instant of the touch is too late.
    const before = (t: number) => (arrival ? t < until - 1e-10 : t <= 1);
    const along = (t: number) => from + change * (t / until);
    const appeal = runner.mustReturn && runner.from !== 0 ? runner.from : null;
    const bag = appeal ?? forcedTo(play, runner);
    if (bag) {
      const at = BAG_AT[bag];
      const foot = Math.max(clock.possession, enters(previous, end, at, at, TOUCH));
      // A foot that left the base before possession cannot complete the force.
      if (before(foot) && distance(interpolate(previous, end, foot), at) <= TOUCH + 1e-10)
        events.push({
          runner,
          when: foot,
          along: along(foot),
          at: bag,
          how: appeal ? "doubledOff" : "force",
        });
    }
    if (play.tick - since <= 4) continue;
    // A departing runner is protected while still touching the base.
    let start = 0;
    if (
      (isOnBag(from) && Math.round(from / LEG) === runner.touched && change >= 0) ||
      from <= 0.5
    ) {
      if (change === 0) continue;
      const edge = from <= 0.5 ? 0.5 : Math.round(from / LEG) * LEG + Math.sign(change) * 0.01;
      start = (until * (edge - from)) / change;
      if (start < 0 || start >= until) continue;
    }
    const part = enters(
      interpolate(previous, end, start),
      interpolate(previous, end, until),
      onPath(along(start)),
      onPath(runner.along),
      REACH.standing.reach,
    );
    const tag = start + (until - start) * part;
    if (before(tag)) events.push({ runner, when: tag, along: along(tag), at: null, how: "tag" });
  }
  // A run has to be strictly before a third out. Ties on a runner's own
  // base have already been excluded above.
  return events.sort((a, b) =>
    Math.abs(a.when - b.when) > 1e-10 ? a.when - b.when : Number("how" in b) - Number("how" in a),
  );
};
