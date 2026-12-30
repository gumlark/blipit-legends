import type { BallPath, GloveMoment, Track } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import type { RecordedPitch } from "@feat/gameplay/context/playEvents";

import { backspin, throwCarry } from "./throwCarry";

/** Simulation ticks per second. */
export const TICKS = 50;

/** Where the ball was at a moment of the script. */
export interface BallKey {
  t: number;
  at: Vec3;
  spin?: Vec3;
  velocity?: Vec3;
}

type Flight = Extract<BallSegment, { kind: "flight" }>;

/** Metres that a ball on the ground is off it, by rounding. */
const ON_GROUND = BALL_RADIUS + 0.01;

/** One smooth flight or roll through all of these, exact at both ends. */
const smoothly = (keys: BallKey[]): Flight => {
  const [first, last] = [keys[0], keys[keys.length - 1]];
  const long = Math.max(1e-6, last.t - first.t);
  const accel = [0, 1, 2].map((n) => {
    let [above, below] = [0, 0];
    for (const { t, at } of keys) {
      const s = t - first.t;
      const straight = first.at[n] + ((last.at[n] - first.at[n]) * s) / long;
      const bend = (s * s - s * long) / 2;
      above += bend * (at[n] - straight);
      below += bend * bend;
    }
    return below > 1e-9 ? above / below : 0;
  }) as unknown as Vec3;
  return { t0: first.t, t1: last.t, kind: "flight", from: first.at, to: last.at, accel };
};

/** Metres between two samples from which a turn is a wall, and not a ball about to lie still. */
const MOVING = 0.4;

/** True when the ball comes off a wall here: no roll or flight turns that sharply. */
const cameOff = (keys: BallKey[], i: number): boolean => {
  const [before, here, after] = [keys[i - 1].at, keys[i].at, keys[i + 1].at];
  const [inX, inZ] = [here[0] - before[0], here[2] - before[2]];
  const [outX, outZ] = [after[0] - here[0], after[2] - here[2]];
  const [fast, back] = [Math.hypot(inX, inZ), Math.hypot(outX, outZ)];
  return Math.min(fast, back) > MOVING && inX * outX + inZ * outZ < 0.7 * fast * back;
};

/** Fit only between adjacent physical samples. A single fit over the whole arc
 * changes exit speed and smooths away drag. Never fit across an impact. */
const measuredLegs = (keys: BallKey[]): Flight[] =>
  keys.slice(1).map((next, i) => {
    const here = keys[i];
    const leg = smoothly([here, next]);
    const dt = next.t - here.t;
    if (here.velocity && dt > 1e-6) {
      const v = here.velocity;
      const a = (n: number) => (2 * ((next.at[n] - here.at[n]) / dt - v[n])) / dt;
      leg.accel = [a(0), a(1), a(2)];
    } else if (keys[i + 2] && here.spin === next.spin) {
      leg.accel = smoothly([here, next, keys[i + 2]]).accel;
    } else if (i && keys[i - 1].spin === here.spin) {
      leg.accel = smoothly([keys[i - 1], here, next]).accel;
    }
    // Changes of spin mark an impulse or a rolling sample. Camera and
    // fielding cues must follow the whole airborne arc between impacts.
    return {
      ...leg,
      spin: here.spin,
      continuation: i ? keys[i - 1].spin === here.spin : undefined,
    };
  });

/** The way through these points: one stretch from bounce to bounce, off a wall too, and one along the ground. */
export const legsThrough = (keys: BallKey[]): Flight[] => {
  if (keys[0]?.spin) return measuredLegs(keys);
  const low = keys.map(({ at }) => at[1] <= ON_GROUND);
  const turns = keys.flatMap((_, i) => {
    const end = i === 0 || i === keys.length - 1;
    // On the ground and off it again, or the other way round.
    return end || cameOff(keys, i) || (low[i] && !(low[i - 1] && low[i + 1])) ? [i] : [];
  });
  return turns.slice(1).map((to, i) => smoothly(keys.slice(turns[i], to + 1)));
};

/** Where the ball is drawn for a point of a path. */
export const onField = ([x, height, z]: readonly [number, number, number]): Vec3 => [
  x,
  Math.max(BALL_RADIUS, height),
  z,
];

const between = (a: BallKey, b: BallKey, t: number): BallKey => {
  const k = (t - a.t) / Math.max(1e-6, b.t - a.t);
  const at = [0, 1, 2].map((n) => a.at[n] + (b.at[n] - a.at[n]) * k) as unknown as Vec3;
  return { t, at };
};

/** The part of a way from one moment to another. */
export const partOf = (
  keys: BallKey[],
  from: number,
  until: number,
  tolerance = keys[0]?.spin ? 1e-6 : 1e-3,
): BallKey[] => {
  const at = (t: number): BallKey => {
    const after = keys.findIndex((key) => key.t >= t);
    if (after === 0) return { ...keys[0], t };
    if (after < 0) return { t, at: keys[keys.length - 1].at, spin: keys[keys.length - 1].spin };
    if (keys[after].t === t) return keys[after];
    return { ...between(keys[after - 1], keys[after], t), spin: keys[after - 1].spin };
  };
  // Do not erase a short hop just before the glove closes.
  const inside = keys.filter(({ t }) => t > from + tolerance && t < until - tolerance);
  return [at(from), ...inside, at(until)];
};

/** How the ball turned at each point of its path in turn. Undefined if the engine didn't work it out. */
const spinsAlong = ({ spins }: BallPath) => {
  let spin: Vec3 | undefined;
  let index = 0;
  return (tick: number): Vec3 | undefined => {
    while (spins && index < spins.length && spins[index][0] <= tick) {
      const [, wx, wy, wz] = spins[index++];
      spin = [wx, wy, wz];
    }
    return spin;
  };
};

/** A batted ball's way as the engine worked it out, from the spot where the bat met it. */
export const battedKeys = (
  path: BallPath,
  { t0, from, launch }: { t0: number; from: Vec3; launch?: RecordedPitch["launch"] },
): BallKey[] => {
  const spinAt = spinsAlong(path);
  return path.points.map(([tick, x, height, z], i) => {
    const key: BallKey = {
      t: t0 + tick / TICKS,
      // The engine records clearance. The renderer positions the centre.
      at: i === 0 ? from : onField([x, height + BALL_RADIUS, z]),
    };
    const spin = spinAt(tick);
    if (spin) key.spin = spin;
    if (i === 0 && spin && launch) {
      const angle = (launch.angle * Math.PI) / 180;
      const spray = (launch.spray * Math.PI) / 180;
      const across = launch.speed * Math.cos(angle);
      key.velocity = [
        across * Math.sin(spray),
        launch.speed * Math.sin(angle),
        -across * Math.cos(spray),
      ];
    }
    return key;
  });
};

/** Metres above the ground up to which a ball can be taken right as it bounces. */
const LOW_CATCH = 0.25;
/** Metres a second at which a thrown ball can come up off the ground. */
const QUICKEST_HOP = 12;

/** Where the glove would hold the ball at that moment, by the middle of its palm. */
export const pocketAt = ({ palm, opens }: GloveMoment): Vec3 => {
  const at = (n: number) => palm[n] + BALL_RADIUS * opens[n];
  // The points of a path are those under the ball, and the ball is drawn there.
  return [at(0), at(1) - BALL_RADIUS, at(2)];
};

/** The ball's way from `t` on through a glove that doesn't hold it and is `moved` that far. */
export const throughGlove = (
  glove: readonly GloveMoment[],
  { t, moved }: { t: number; moved: Vec3 },
): Flight[] => {
  const keys = glove.map(({ tick, ball }) => ({
    t: t + (tick - glove[0].tick) / TICKS,
    at: onField([ball[0] + moved[0], ball[1] + moved[1], ball[2] + moved[2]]),
  }));
  return keys.slice(1).map((next, i) => ({
    t0: keys[i].t,
    t1: next.t,
    kind: "flight",
    from: keys[i].at,
    to: next.at,
    accel: [0, 0, 0],
  }));
};

/** Play the measured throw at its recorded pace. The simulation works at
 * player centres. Blend the endpoint offsets to meet the animated hand
 * and glove, keeping lateral drift and the actual ground contact.
 * In the air it carries with backspin and slows down like a real throw. */
export const recordedThrow = (
  path: BallPath,
  seconds: number,
  t0: number,
  t1: number,
  hand: Vec3,
  glove?: Vec3,
): Flight[] => {
  const spinAt = spinsAlong(path);
  const keys = partOf(
    path.points.map(([tick, x, y, z]) => ({
      t: tick / TICKS,
      at: onField([x, y, z]),
      spin: spinAt(tick),
    })),
    0,
    seconds,
    1e-6,
  );
  const end = keys[keys.length - 1].at;
  const touches = path.lands / TICKS;
  // Only an animated glove far above the recorded one makes a ball jump like that: no hop, then.
  const rise = glove ? glove[1] - BALL_RADIUS : 0;
  const jumps = rise > LOW_CATCH && touches < seconds && rise / (seconds - touches) > QUICKEST_HOP;
  const ground = jumps ? seconds : touches;
  const adjusted = keys.map(({ t, at }, i): BallKey => {
    if (!i) return { t: t0, at: hand };
    const k = t / seconds;
    // A deflection starts at the animated pocket. From the first hop onward,
    // use the recorded ball alone, even for a pickup between tracking samples.
    if (!glove) {
      const fade = ground > 0 ? Math.max(0, 1 - t / Math.min(seconds, ground)) : 0;
      const offset = (n: number) => at[n] + fade * (hand[n] - keys[0].at[n]);
      return { t: t0 + k * (t1 - t0), at: onField([offset(0), offset(1), offset(2)]) };
    }
    if (i === keys.length - 1) return { t: t1, at: glove };
    const shift = (n: number) =>
      at[n] + (1 - k) * (hand[n] - keys[0].at[n]) + k * (glove[n] - end[n]);
    const height =
      ground >= seconds
        ? shift(1)
        : t <= ground
          ? at[1] + (1 - t / ground) * (hand[1] - keys[0].at[1])
          : at[1] + ((t - ground) / (seconds - ground)) * (glove[1] - end[1]);
    return { t: t0 + k * (t1 - t0), at: onField([shift(0), height, shift(2)]) };
  });
  // An arc of the older engines is that of a ball without spin at an even pace. The ends stay.
  const lands = t0 + (Math.min(ground, seconds) / seconds) * (t1 - t0);
  const landing = adjusted.findLast(({ t }) => t <= lands + 1e-6)!;
  const carry = throwCarry(hand, landing.at, lands - t0);
  const spin = backspin(hand, landing.at, lands - t0);
  const carried = adjusted.map(({ t, at }): BallKey => {
    const bend = !path.spins && t < lands ? ((t - t0) * (lands - t)) / 2 : 0;
    return bend
      ? { t, at: onField([0, 1, 2].map((n) => at[n] - carry[n] * bend) as unknown as Vec3) }
      : { t, at };
  });
  return carried.slice(1).map((next, i) => {
    const start = carried[i],
      segment = smoothly([start, next]);
    if (keys[i + 2] && keys[i + 2].t <= ground)
      segment.accel = smoothly([start, next, carried[i + 2]]).accel;
    else if (i && keys[i + 1].t <= ground)
      segment.accel = smoothly([carried[i - 1], start, next]).accel;
    if (path.spins) segment.spin = keys[i].spin;
    else if (next.t <= lands + 1e-6) segment.spin = spin;
    return { ...segment, continuation: i ? keys[i].t !== ground : undefined };
  });
};

/** Where the ball was all through the play, a tenth of a second apart. */
export const trackedKeys = ({ rows, from, every }: Track, t0: number): BallKey[] =>
  rows.map((row, i) => {
    const [x, height, z] = row.slice(-3);
    return {
      t: t0 + (from + i * every) / TICKS,
      at: onField([x / 100, height / 100, z / 100]),
    };
  });

/** Metres a second, every second, that a falling ball gets faster. */
const GRAVITY = 9.81;
/** Seconds in which a ball that got away goes over from where we saw it to where the engine has it. */
const STRAIGHTENS = 0.5;

/** The way of a pitch that got away: it comes down from the mitt, and then it rolls. */
export const dropsFrom = (keys: BallKey[], from: Vec3): BallKey[] =>
  keys.map(({ t, at }, i) => {
    if (i === 0) return { t, at: from };
    const since = t - keys[0].t;
    const left = Math.max(0, 1 - since / STRAIGHTENS);
    const off = (n: 0 | 2): number => at[n] + (from[n] - keys[0].at[n]) * left;
    return { t, at: [off(0), Math.max(at[1], from[1] - (GRAVITY * since ** 2) / 2), off(2)] };
  });

/**
 * The samples of a ball that somebody picks up at `t`. The one after that is in their hands
 * already, so where it was at the end comes from the last two before.
 */
export const untilPicked = (
  keys: BallKey[],
  { since, t }: { since: number; t: number },
): BallKey[] => {
  const before = keys.filter((key) => key.t < t - 1e-3);
  // Too soon after the last touch to know which way it was going.
  if (before.filter((key) => key.t > since - 1e-3).length < 2) return keys;
  const [one, last] = before.slice(-2);
  const k = (t - last.t) / (last.t - one.t);
  const on = (n: 0 | 1 | 2): number => last.at[n] + (last.at[n] - one.at[n]) * k;
  return [...before, { t, at: onField([on(0), on(1), on(2)]) }];
};
