import type {
  Bag,
  BagCall,
  BallPath,
  FielderNow,
  GroundSpot,
  LivePlay,
  RunnerNow,
  Setup,
  Triple,
} from "../contract";
import { hypot } from "../math";
import {
  BAG_AT,
  ballAt,
  BASE_MIDDLE,
  type BatPhysics,
  crossingFirst,
  distance,
  fallOf,
  FIRST_TOUCH,
  isOnBag,
  LEG,
  onPath,
  onRunnerBase,
  plantTime,
  REACH,
  reachForTag,
  runnerSpot,
  shoeTouch,
  TICKS,
  touchRunner,
} from "../physics";
import type { Dice } from "../random";
import { judgeBase } from "./judgeBase";
import { forcedTo, TOUCH } from "./live";

/** All fractions are local to the present tick. Neither clocks nor interim touches enter saves. */
export interface Arrival {
  runner: RunnerNow;
  bag: Bag;
  when: number;
  returning: boolean;
  /** A displaced stride can continue across the bag after the first shoe contact. */
  movingUntil?: number;
  call?: BagCall;
}

export interface FieldClock {
  previous: Map<FielderNow, GroundSpot>;
  starts: Map<
    RunnerNow,
    { along: number; spot: GroundSpot; pace: number; protected: boolean; offset: boolean }
  >;
  slides?: Map<RunnerNow, NonNullable<RunnerNow["slide"]>>;
  unprotected?: Map<RunnerNow, number>;
  arrivals: Arrival[];
  possession: number;
}

const BASES = Object.values(BAG_AT);

/** Sweep every held tick. A new receiver cannot tag immediately, but can
 * beat a runner to a force or retouch and can catch before a first hop. */
export const fieldClock = (play: LivePlay, physics?: BatPhysics): FieldClock | undefined => {
  const { ball, tick } = play;
  if (ball.mode !== "held") {
    if (ball.path.leaves && tick >= ball.path.leaves.tick) return;
    const lands = ball.mode === "batted" ? ball.path.startTick + ball.path.lands : Infinity;
    // Even if the runner is still well short, a receiver can secure the
    // throw with a foot on the bag and step away before the sample ends.
    // Also clock direct pickups and relay throws beside any bag. The holder
    // may secure a grounder and step off first in the very same sample.
    const at = ballAt(ball.path, tick);
    const nearBag =
      at.height <= REACH.fence.top &&
      BASES.some(([x, z]) => Math.abs(x - at.x) <= 4 && Math.abs(z - at.z) <= 4);
    if (
      !nearBag &&
      !(lands > tick - 1 && lands <= tick) &&
      !play.runners.some(
        (r) =>
          r.done === null &&
          (r.slide ||
            (r.from === 0 && r.touched === 0 && r.along + r.speed / TICKS >= FIRST_TOUCH) ||
            Math.abs(r.along - Math.round(r.along / LEG) * LEG) <=
              Math.max(Math.abs(r.pace), r.speed) / TICKS),
      )
    )
      return;
  }
  const clock: FieldClock = { previous: new Map(), starts: new Map(), arrivals: [], possession: 0 };
  for (const r of play.runners) {
    if (r.done !== null) continue;
    // Save the whole position before a sidestep, collision or first step into a slide.
    const spot = runnerSpot(r);
    clock.starts.set(r, {
      along: r.along,
      spot,
      pace: r.pace,
      offset: !!r.aside,
      protected: !!r.touched && !r.slide && onRunnerBase(r, r.touched, physics, r.along, spot),
    });
    if (r.slide) {
      (clock.slides ??= new Map()).set(r, { ...r.slide });
      clock.unprotected ??= new Map();
    }
  }
  return clock;
};

/** Check the plant after movement and collisions, before a throw can be
 * judged against it. A displaced player at the right distance may still
 * need to step back onto the bag. Slides already have their own sweep. */
export const checkSteps = (clock: FieldClock, physics: BatPhysics) => {
  for (const [runner, before] of clock.starts) {
    if (runner.slide || clock.slides?.has(runner) || runner.done !== null) continue;
    const arrival = clock.arrivals.find((a) => a.runner === runner);
    if (arrival) {
      const through = runner.from === 0 && arrival.bag === 1 && !arrival.returning;
      // The solver has already carried a first-base stride through the
      // lip. Use its actual endpoint, including any change of speed.
      const end = runnerSpot(runner);
      // Only an upright stride can queue this arrival. A knockdown at
      // the end of the same tick cannot erase an earlier shoe contact.
      let hit = shoeTouch(physics, arrival.bag, before.spot, end);
      // A knockdown can end the sweep exactly tangent to the bag. A
      // stationary cast there checks that last instant without extending it.
      if (hit === undefined && through && shoeTouch(physics, arrival.bag, end, end) !== undefined)
        hit = 1;
      const displaced = before.offset || !!(runner.aside?.x || runner.aside?.z);
      if (hit === undefined) {
        clock.arrivals.splice(clock.arrivals.indexOf(arrival), 1);
        if (!through || runner.along >= LEG) runner.pace = 0;
      } else if (through) {
        // On the straight path, the planted toe crosses the flat face
        // exactly at FIRST_TOUCH. Keep that time after the cast confirms
        // contact so rounding the cast cannot break an exact tie.
        // Through first, even a purely forward shove changes the time.
        // Other bases retain the planned plant unless the shoe moved.
        if (before.offset || runner.aside) arrival.when = hit;
      } else if (displaced || arrival.when === 0) {
        // A straight arrival plants at the planned stride time. A lateral
        // step sweeps the shoe instead, even if the stride ends off the bag.
        const span = arrival.when || 1;
        arrival.movingUntil = span;
        arrival.when = hit * span;
        if (arrival.bag !== 4 && shoeTouch(physics, arrival.bag, end, end) === undefined) {
          const back = shoeTouch(physics, arrival.bag, end, before.spot);
          if (back !== undefined)
            (clock.unprotected ??= new Map()).set(
              runner,
              Math.max(arrival.when, (1 - back) * span),
            );
        }
      }
      continue;
    }
    const bag = runner.touched;
    if (!bag || runner.down !== undefined || runner.mustReturn || (!before.offset && !runner.aside))
      continue;
    const held = before.protected;
    if (!held && onRunnerBase(runner, bag, physics)) {
      const when = shoeTouch(physics, bag, before.spot, runnerSpot(runner));
      if (when !== undefined) clock.arrivals.push({ runner, bag, when, returning: true });
    } else if (
      held &&
      (isOnBag(runner.along) || crossingFirst(runner)) &&
      !onRunnerBase(runner, bag, physics)
    ) {
      const back = shoeTouch(physics, bag, runnerSpot(runner), before.spot);
      (clock.unprotected ??= new Map()).set(runner, back === undefined ? 0 : 1 - back);
    }
  }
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
  tipped = false,
): number => {
  const last = tick - path.startTick;
  if ((!tipped && last <= 6) || receiver.busyUntil >= tick) return 1;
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
  // Nobody has it before it is on its own: a ball that a glove lets go starts later than its touch.
  const starts = Math.max(0, 1 - last);
  let hi = 1,
    lo = starts;
  for (let i = path.points.length - 1; i >= 0; i--) {
    const t = path.points[i]![0] - (last - 1);
    if (t >= 1) continue;
    if (t <= starts) break;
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
      how: BagCall["kind"];
      call?: BagCall;
    };

/** Metres from the middle of a base within which a foot in full stride is on it. */
const STRIDE = 0.9;
/** True for a fielder on his way to first who steps on it before the batter does. He needs no tag. */
const stepsOnFirst = (
  holder: FielderNow,
  spot: GroundSpot,
  runner: RunnerNow,
  from: number,
  pace: number,
) => {
  if (runner.from !== 0 || runner.touched > 0 || pace <= 0 || from >= FIRST_TOUCH) return false;
  const [dx, dz] = [BASE_MIDDLE[1][0] - spot[0], BASE_MIDDLE[1][1] - spot[1]];
  const { vx, vz } = holder;
  const toward = dx * vx + dz * vz;
  if (toward <= hypot(dx, dz)) return false;
  // A defender can be gaining on first yet run straight past it. Aim for
  // the force only if the path comes within a stride before the runner.
  // Actual contact is still decided by plantTime after possession.
  const closest = Math.min(toward / (vx * vx + vz * vz), (FIRST_TOUCH - from) / pace);
  return hypot(dx - closest * vx, dz - closest * vz) < STRIDE;
};

/** Choose one target using only the last observation. A late change in the
 * runner's route doesn't move the glove until the next sample. */
const aimGlove = (
  holder: FielderNow,
  previous: GroundSpot,
  since: number,
  clock: FieldClock,
  tick: number,
  physics: BatPhysics,
) => {
  let target: RunnerNow | undefined;
  let at: GroundSpot = previous;
  let nearest = 3.2;
  for (const [runner, { along: from, spot: point, pace, protected: safe }] of clock.starts) {
    if (runner.done !== null || from < 0.5) continue;
    if (safe) continue;
    if (stepsOnFirst(holder, previous, runner, from, pace)) continue;
    const far = distance(previous, point);
    if (far < nearest) {
      target = runner;
      nearest = far;
      at = point;
    }
  }
  if (!target) {
    delete holder.tag;
    return;
  }
  return reachForTag(
    holder,
    since,
    previous,
    target,
    at,
    clock.slides?.get(target),
    tick,
    physics.tagArm,
  );
};

/** Order the contacts, not just the runners' arrivals. A tag between bags can
 * remove a force elsewhere, and returning to a bag protects against a tag. */
export const contacts = (
  play: LivePlay,
  clock: FieldClock,
  hands: { physics?: BatPhysics; umpires?: Setup["umpires"] },
  dice: Dice,
): Contact[] => {
  const events: Contact[] = [...clock.arrivals];
  if (play.ball.mode !== "held") return events.sort((a, b) => a.when - b.when);
  const { by, since } = play.ball;
  const holder = play.fielders.find((f) => f.id === by)!;
  const previous = clock.previous.get(holder)!;
  const end: GroundSpot = [holder.x, holder.z];
  const glove =
    hands.physics && play.tick > since && play.tick >= holder.busyUntil
      ? aimGlove(holder, previous, since, clock, play.tick, hands.physics)
      : undefined;
  for (const [runner, { along: from, spot: first, protected: safe }] of clock.starts) {
    if (runner.done !== null) continue;
    const arrival = clock.arrivals.find((a) => a.runner === runner);
    const until = arrival?.when ?? 1;
    const movingUntil = arrival?.movingUntil ?? until;
    if (movingUntil <= 0) continue;
    const change = runner.along - from;
    const along = (t: number) => from + change * Math.min(1, t / movingUntil);
    const appeal = runner.mustReturn && runner.from !== 0 ? runner.from : null;
    const bag = appeal ?? forcedTo(play, runner);
    const record = (
      how: BagCall["kind"],
      at: Bag | null,
      when: number,
      point?: Triple,
      afterLoss = false,
    ) => {
      if (!(when >= 0 && when <= 1)) return;
      const base =
        at ??
        arrival?.bag ??
        runner.slide?.bag ??
        (change < 0 ? Math.floor(from / LEG) : Math.ceil(from / LEG));
      const call =
        hands.physics && base >= 1 && base <= 4
          ? judgeBase(
              hands.umpires,
              dice,
              runner.id,
              by,
              base as Bag,
              how,
              interpolate(previous, end, when),
              play.tick - 1 + when,
              arrival && !afterLoss ? play.tick - 1 + arrival.when : undefined,
              point,
            )
          : undefined;
      if (!(call?.out ?? (!arrival || when < until - 1e-10))) {
        if (call && arrival && (!arrival.call || arrival.call.contactTick > call.contactTick))
          arrival.call = call;
        return;
      }
      // A mistaken out call still has to precede the arrival in the
      // official ordering. Keep unmodified times on the replay record.
      const time = afterLoss ? when : Math.min(when, until);
      events.push({ runner, when: time, along: along(time), at, how, ...(call && { call }) });
    };
    if (bag) {
      const at = hands.physics ? BASE_MIDDLE[bag] : BAG_AT[bag];
      const foot = hands.physics
        ? plantTime(hands.physics, bag, holder, previous, clock.possession)
        : Math.max(clock.possession, enters(previous, end, at, at, TOUCH));
      // A foot that left the base before possession cannot complete the force.
      if (foot <= 1 && distance(interpolate(previous, end, foot), at) <= TOUCH + 1e-10)
        record(appeal ? "doubledOff" : "force", bag, foot);
    }
    if (play.tick - since <= 4) continue;
    // The instant a sliding player leaves the base starts a fresh tag window.
    const prior = clock.slides?.get(runner);
    const slide = prior ?? runner.slide;
    const loss = clock.unprotected?.get(runner);
    const offAgain = loss !== undefined && arrival?.movingUntil !== undefined && loss >= until;
    let start = offAgain ? 0 : (loss ?? 0);
    if (slide) {
      if (slide.phase === "held" && loss === undefined && !arrival) continue;
    } else if (loss === undefined && (safe || from <= 0.5)) {
      if (crossingFirst(runner, from)) continue;
      if (change === 0) continue;
      const edge = from <= 0.5 ? 0.5 : Math.round(from / LEG) * LEG + Math.sign(change) * 0.01;
      start = (until * (edge - from)) / change;
    }
    if (start < 0 || (start >= until && !offAgain)) continue;
    if (hands.physics) {
      if (!glove) continue;
      const last = runnerSpot(runner);
      const fall = fallOf(runner, play.tick);
      // Keep the original stride clock even if the shoe touched early.
      // A glove held against him can make a new tag once his foot leaves.
      const swipe = (begin: number, end: number) => {
        const stop = Math.min(end, movingUntil);
        const limb = interpolate(first, last, Math.min(1, begin / movingUntil));
        const finish = stop === movingUntil ? last : interpolate(first, last, stop / movingUntil);
        return (
          touchRunner(
            hands.physics!,
            glove,
            limb,
            finish,
            slide,
            begin,
            stop,
            limb,
            undefined,
            fall,
          ) ??
          (end > movingUntil &&
            touchRunner(
              hands.physics!,
              glove,
              last,
              last,
              slide,
              Math.max(begin, movingUntil),
              end,
              first,
              undefined,
              fall,
            ))
        );
      };
      const touch = swipe(start, offAgain ? loss : 1);
      if (touch) record("tag", null, touch.when, touch.point);
      if (offAgain) {
        const late = swipe(loss, 1);
        if (late) record("tag", null, late.when, late.point, true);
      }
    } else {
      const part = enters(
        interpolate(previous, end, start),
        interpolate(previous, end, until),
        onPath(along(start)),
        onPath(runner.along),
        REACH.standing.reach,
      );
      record("tag", null, start + (until - start) * part);
    }
  }
  // A run has to be strictly before a third out. Ties on a runner's own
  // base have already been excluded above.
  return events.sort((a, b) =>
    Math.abs(a.when - b.when) > 1e-10 ? a.when - b.when : Number("how" in b) - Number("how" in a),
  );
};
