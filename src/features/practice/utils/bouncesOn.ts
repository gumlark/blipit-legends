import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS, GRAVITY } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { flightPosition, flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";

type Flight = Extract<BallSegment, { kind: "flight" }>;

/** The grass and the wall of the engine: what a hop keeps, and m/s² that a rolling ball loses. */
const HOP = { up: 0.4, along: 0.5, least: 0.7 } as const;
const OFF_WALL = { back: 0.38, along: 0.7 } as const;
const SLOWS = 4.2;
/** Metres a second at which it lies still. */
const STILL = 0.05;
/** Seconds of rolling in one stretch, so that it turns as fast as it goes. */
const STRETCH = 0.1;
/** Seconds between two looks at how near the wall is, and metres at which it touches it. */
const LOOK = 1 / 60;
const TOUCHES = 0.1;
/** No foul bounces and rolls through more stretches than this. */
const MOST = 200;

const lowest = ([x, , z]: Vec3): number => groundHeight(x, z) + BALL_RADIUS;
const roomAt = ([x, , z]: Vec3): number => distanceToWall(x, z);

/** The stretch until it comes down, or a short one along the ground. */
const nextLeg = (t0: number, from: Vec3, [vx, vy, vz]: Vec3, spin?: Vec3): Flight => {
  const high = Math.max(0, from[1] - lowest(from));
  if (vy > 0 || high > 0.01) {
    const lasts = (vy + Math.sqrt(vy ** 2 + 2 * GRAVITY * high)) / GRAVITY;
    const to: Vec3 = [from[0] + vx * lasts, from[1] - high, from[2] + vz * lasts];
    return { t0, t1: t0 + lasts, kind: "flight", from, to, accel: [0, -GRAVITY, 0], spin };
  }
  const speed = Math.hypot(vx, vz);
  const lasts = Math.min(STRETCH, speed / SLOWS);
  const slows = (v: number): number => (-v / speed) * SLOWS;
  const accel: Vec3 = [slows(vx), 0, slows(vz)];
  const on = (n: 0 | 2, v: number): number => from[n] + v * lasts + (accel[n] * lasts ** 2) / 2;
  return {
    t0,
    t1: t0 + lasts,
    kind: "flight",
    from,
    to: [on(0, vx), from[1], on(2, vz)],
    accel,
    spin: [vz / BALL_RADIUS, 0, -vx / BALL_RADIUS],
  };
};

/** The same stretch, up to the wall if that is in its way. */
const untilWall = (leg: Flight): { leg: Flight; isWall: boolean } => {
  const began = roomAt(leg.from);
  const touches = (t: number): boolean => {
    const room = roomAt(flightPosition(leg, t));
    return room < TOUCHES && room < began;
  };
  for (let t = leg.t0; t < leg.t1; t += LOOK) {
    let until = Math.min(t + LOOK, leg.t1);
    if (!touches(until)) continue;
    // A fast one is well past it by the next look.
    let clear = t;
    for (let n = 0; n < 8; n++) {
      const middle = (clear + until) / 2;
      if (touches(middle)) until = middle;
      else clear = middle;
    }
    return { leg: { ...leg, t1: until, to: flightPosition(leg, until) }, isWall: true };
  }
  return { leg, isWall: false };
};

/** Back off the wall, which takes more of its speed than of what goes along it. */
const offWall = (at: Vec3, [vx, vy, vz]: Vec3): Vec3 => {
  const [x, , z] = at;
  const slope = [
    distanceToWall(x + 0.1, z) - distanceToWall(x - 0.1, z),
    distanceToWall(x, z + 0.1) - distanceToWall(x, z - 0.1),
  ] as const;
  const long = Math.hypot(...slope) || 1;
  const [nx, nz] = [slope[0] / long, slope[1] / long];
  const into = Math.min(0, vx * nx + vz * nz);
  const turned = (v: number, n: number): number =>
    (v - into * n) * OFF_WALL.along - into * n * OFF_WALL.back;
  return [turned(vx, nx), vy, turned(vz, nz)];
};

/**
 * What a ball does after `last`, with nobody there to pick it up: it hops, rolls and comes off the
 * wall until it lies still. The engine's record of a foul ends where the umpire knows that it is
 * one, however fast the ball still goes.
 */
export const bouncesOn = (last: Flight): BallSegment[] => {
  const legs: Flight[] = [];
  let { t1: t, to: at } = last;
  let speed = flightVelocity(last, t);
  let isDown = at[1] - lowest(at) < 0.01;
  let isWall = false;
  while (legs.length < MOST) {
    const [vx, vy, vz] = speed;
    if (isWall) speed = offWall(at, speed);
    else if (isDown && vy < 0) {
      const up = -vy * HOP.up;
      // One that hardly comes down any more rolls on as fast as it is.
      speed = up < HOP.least ? [vx, 0, vz] : [vx * HOP.along, up, vz * HOP.along];
    }
    if (isDown && speed[1] <= 0 && Math.hypot(speed[0], speed[2]) < STILL) break;
    const { isWall: stops, leg } = untilWall(nextLeg(t, at, speed, last.spin));
    // Only what knocks against something is heard.
    const rolls = isDown && speed[1] <= 0;
    legs.push({ ...leg, continuation: rolls && legs.length > 0 && !isWall });
    speed = flightVelocity(leg, leg.t1);
    [t, at, isWall, isDown] = [leg.t1, leg.to, stops, leg.to[1] - lowest(leg.to) < 0.01];
  }
  return [...legs, { t0: t, t1: t + 60, kind: "dead", at }];
};
