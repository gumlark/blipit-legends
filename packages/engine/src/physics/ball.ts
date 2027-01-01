import type { Bag, Ballpark, BallPath, BallPoint, GroundSpot, Launch, Weather } from "../contract";
import { clamp, cos, hypot, keep, radians, sin } from "../math";
import type { BatPhysics, Vector } from "./batPhysics";
import type { OnTheMound } from "./comebacker";
import { intoWall, isFair, ownPark, roomAt, wallHeight } from "./field";
import { RADIUS } from "./impact";
import { movedPath } from "./movedPath";
import { movedLoose, throwFor } from "./movedThrow";
import type { Thing } from "./solid";
import { spinningPath } from "./spinningPath";
import { adjustThrow } from "./throwFlight";

export const TICKS = 50;
const GRAVITY = 9.81;
/** Metres a second lost every second by a ball on the grass. */
const FRICTION = 5;
/** Ticks between two points of a path. The ball is never more than 2 cm off a true arc. */
const STEP = 5;

/** A thrown or loose ball: one plain arc along a line, and the roll after it. */
interface Arc {
  from: GroundSpot;
  /** Unit direction along the ground. */
  dir: GroundSpot;
  /** Seconds in the air, 0 for a ball on the ground from the start. */
  hang: number;
  /** Metres covered in the air. */
  carry: number;
  /** Metres above the hand or bat at the top. */
  peak: number;
  /** Metres a second when it starts to roll. */
  roll: number;
  /** Metres from the start at which a wall stops it. */
  wall: number;
}

const heightAt = (arc: Arc, seconds: number): number => {
  if (seconds >= arc.hang) return 0;
  const part = seconds / arc.hang;
  return (1 - part) * 1.2 + 4 * arc.peak * part * (1 - part);
};

/** Metres covered, wall or no wall. */
const goneAt = (arc: Arc, seconds: number): number => {
  if (seconds < arc.hang) return (arc.carry * seconds) / arc.hang;
  const rolling = Math.min(seconds - arc.hang, arc.roll / FRICTION);
  return arc.carry + rolling * (arc.roll - (FRICTION * rolling) / 2);
};

const millimetres = (metres: number): number => keep(metres, 3);

const trace = (arc: Arc, startTick: number): BallPath => {
  const { from, dir, hang, carry, wall } = arc;
  const down = hang * TICKS;
  // Off the wall is as good as off the ground.
  const lands = hang > 0 && wall < carry ? (down * wall) / carry : down;
  const end = down + (arc.roll / FRICTION) * TICKS;
  const times = [lands, down, end];
  for (let tick = 0; tick < end; tick += STEP) times.push(tick);
  times.sort((a, b) => a - b);
  const points: BallPoint[] = [];
  for (const tick of times) {
    if (points.length > 0 && tick === points[points.length - 1]![0]) continue;
    const gone = goneAt(arc, tick / TICKS);
    const at = Math.min(gone, wall);
    points.push([
      tick,
      millimetres(from[0] + dir[0] * at),
      millimetres(heightAt(arc, tick / TICKS)),
      millimetres(from[1] + dir[1] * at),
    ]);
    if (gone >= wall && tick >= down) break;
  }
  return { startTick, points, lands, leaves: null };
};

export interface BallSpot {
  readonly x: number;
  readonly z: number;
  readonly height: number;
  readonly landed: boolean;
}
/** Every fielder looks ahead along the same path again and again, so whole ticks are kept. */
const looked = new WeakMap<BallPath, BallSpot[]>();

/** Where the ball is, `tick` counted from the start of the play. */
export const ballAt = (path: BallPath, tick: number): BallSpot => {
  if (!Number.isInteger(tick) || tick < 0) return workOut(path, tick);
  let spots = looked.get(path);
  if (!spots) looked.set(path, (spots = []));
  return (spots[tick] ??= workOut(path, tick));
};

const workOut = ({ points, startTick, lands }: BallPath, tick: number): BallSpot => {
  const since = Math.max(0, tick - startTick);
  const landed = since >= lands;
  // The first point after this moment.
  let low = 0;
  let high = points.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (points[middle]![0] > since) high = middle;
    else low = middle + 1;
  }
  const [t0, x0, h0, z0] = points[Math.max(0, low - 1)]!;
  const [t1, x1, h1, z1] = points[Math.min(low, points.length - 1)]!;
  const part = t1 > t0 ? (since - t0) / (t1 - t0) : 0;
  return {
    x: x0 + (x1 - x0) * part,
    z: z0 + (z1 - z0) * part,
    height: h0 + (h1 - h0) * part,
    landed,
  };
};

/** Where it first touches the ground or a wall. */
export const landingOf = (path: BallPath): GroundSpot => {
  const { x, z } = ballAt(path, path.startTick + path.lands);
  return [x, z];
};

/** Tick at which the ball has stopped by itself. */
export const restTick = (path: BallPath): number =>
  path.startTick + Math.ceil(path.points[path.points.length - 1]![0]);

/*
 * A batted ball: air, lift from backspin, wind and temperature, then hops and a roll, and
 * whatever wall it meets. The numbers for drag, lift and the grass come from the fielding of the
 * game before this one, where they gave major-league hits and home runs.
 */
const DRAG = 0.00623;
/** Lift at 28 degrees or higher. Flatter balls carry less of it. */
const LIFT = 0.00312;
/** Metres a second lost every second by a hit ball on the grass, hopping or rolling. */
const GRASS = 4.2;
/** Share of its speed downward that a ball keeps in a hop. */
const HOP = 0.4;
/** Share of its speed that a ball keeps when it comes back off a wall. */
const WALL = 0.38;
const MILD = 22.2;
const FROM_ZERO = 273.15;
/** Steps a second when a flight is worked out. */
const FINE = 100;
const LONGEST_FLIGHT = 14 * FINE;

export interface Followed {
  /** Seconds to follow the ball after it comes down. All the way when absent. */
  onGround?: number;
  /** Who stands on the mound, in the ball's way. Nobody does in batting practice. */
  pitcher?: OnTheMound;
}

export const battedPath = (
  launch: Launch,
  startTick: number,
  weather?: Weather,
  physics?: BatPhysics,
  { onGround = Infinity, pitcher }: Followed = {},
): BallPath => {
  if (launch.spin && physics?.flyBall)
    return movedPath(physics.flyBall, launch, {
      startTick,
      weather,
      ticks: TICKS,
      onGround,
      pitcher,
    });
  if (launch.spin) return spinningPath(launch, startTick, weather, TICKS);
  const park = ownPark(weather?.park);
  const angle = radians(launch.angle);
  const spray = radians(launch.spray);
  const across = launch.speed * cos(angle);
  let [x, h, z] = [0, 0.9, 0];
  let [vx, vh, vz] = [across * sin(spray), launch.speed * sin(angle), -across * cos(spray)];
  const [windX, windZ] = weather?.wind ?? [0, 0];
  // Warm air is thinner, so it holds the ball back less.
  const density = (MILD + FROM_ZERO) / ((weather?.celsius ?? MILD) + FROM_ZERO);
  const drag = DRAG * density;
  const lift = LIFT * density * clamp(launch.angle / 28, -0.4, 1);

  const points: BallPoint[] = [[0, 0, 0.9, 0]];
  let lands: number | null = null;
  let leaves: BallPath["leaves"] = null;
  const mark = (tick: number) => {
    if (tick > points[points.length - 1]![0])
      points.push([tick, millimetres(x), millimetres(h), millimetres(z)]);
  };
  const leave = (tick: number, how: "fence" | "bounce" | "foul") => {
    leaves ??= { tick: startTick + Math.ceil(tick), how };
  };

  for (let step = 1; step <= LONGEST_FLIGHT; step++) {
    const tick = (step * TICKS) / FINE;
    if (lands === null) {
      // Wind barely reaches a ball near the ground.
      const share = clamp(h / 12, 0, 1);
      const [rx, rz] = [vx - windX * share, vz - windZ * share];
      const flat = hypot(rx, rz);
      const speed = hypot(flat, vh);
      const up = flat > 0 ? (lift * speed * vh) / flat : 0;
      vx -= (drag * speed + up) * (rx / FINE);
      vz -= (drag * speed + up) * (rz / FINE);
      vh += (lift * speed * flat - drag * speed * vh - GRAVITY) / FINE;
    } else {
      const speed = hypot(vx, vz);
      const left = Math.max(0, speed - GRASS / FINE);
      if (speed > 0) [vx, vz] = [(vx * left) / speed, (vz * left) / speed];
      if (h > 0 || vh > 0) vh -= GRAVITY / FINE;
    }
    x += vx / FINE;
    h += vh / FINE;
    z += vz / FINE;

    if ((park || hypot(x, z) > (isFair([x, z]) ? 100 : 15)) && roomAt([x, z], park) <= 0) {
      const how = !isFair([x, z]) && lands === null ? "foul" : lands === null ? "fence" : "bounce";
      if (h > wallHeight([x, z], park)) {
        mark(tick);
        leave(tick, how);
        // The rest of the way down, for the picture.
        while (h > 0 && how !== "bounce") {
          step++;
          vh -= GRAVITY / FINE;
          x += (vx *= 0.995) / FINE;
          z += (vz *= 0.995) / FINE;
          h = Math.max(0, h + vh / FINE);
          if (step % (STEP * (FINE / TICKS)) === 0 || h === 0) mark((step * TICKS) / FINE);
        }
        lands ??= points[points.length - 1]![0];
        break;
      }
      // Back off the wall, and no longer a catch.
      const [nx, nz] = intoWall([x, z], park);
      const into = vx * nx + vz * nz;
      if (into > 0) {
        vx = (vx - 2 * into * nx) * WALL;
        vz = (vz - 2 * into * nz) * WALL;
      }
      const back = roomAt([x, z], park) - 0.05;
      x += nx * back;
      z += nz * back;
      mark(tick);
      if (lands === null) {
        lands = tick;
        if (!isFair([x, z])) leave(tick, "foul");
      }
    }
    if (h <= 0 && vh < 0) {
      h = 0;
      if (lands === null) {
        lands = tick;
        // A flat ball keeps most of its speed, a steep one hops and stops.
        const flat = hypot(vx, vz);
        const total = hypot(flat, vh);
        const keeps = total > 0 ? 0.75 * (flat / total) * (flat / total) : 0;
        vx *= keeps;
        vz *= keeps;
        // Nothing bends once it is down, so a ball that lands fair rolls fair.
        if (!isFair([x, z])) leave(tick, "foul");
      }
      vh *= -HOP;
      if (vh < 0.7) vh = 0;
      mark(tick);
    }
    if (vh === 0 && h === 0 && hypot(vx, vz) === 0) {
      mark(tick);
      break;
    }
    if (step % (STEP * (FINE / TICKS)) === 0) mark(tick);
  }
  return { startTick, points, lands: lands ?? points[points.length - 1]![0], leaves };
};

/** Metres beyond which a relay man comes out for an outfielder's throw, and gets it unless it goes home. */
export const LONG_THROW = 72;
/** With a play at the plate they let it fly from farther out. */
export const relayFrom = (bag: Bag): number => (bag === 4 ? 92 : LONG_THROW);
/** Seconds a throw is in the air. A long one loses speed. */
export const throwTime = (far: number, arm: number): number =>
  (far / arm) * (1 + Math.max(0, far - 55) * 0.004);

/** Metres a ball can go in a direction before it reaches the wall. */
const roomAhead = (from: GroundSpot, dir: GroundSpot, most: number, park?: Ballpark): number => {
  for (let gone = 0; gone < most; gone += 0.5)
    if (roomAt([from[0] + dir[0] * gone, from[1] + dir[1] * gone], park) < 0.3)
      return Math.max(0, gone - 0.5);
  return most;
};

/** A thrown ball may cross its target in mid-air or after a short hop.
 * Keep the target clock separate from the time of the first ground contact.
 * The same free flight continues from a glancing glove impact. */
export const freeFlight = (
  from: GroundSpot,
  height: number,
  velocity: Vector,
  startTick: number,
  weather?: Weather,
  targetSeconds?: number,
): BallPath => {
  const speed = hypot(velocity.x, velocity.z);
  const dir: GroundSpot = speed > 0 ? [velocity.x / speed, velocity.z / speed] : [0, 0];
  const points: BallPoint[] = [[0, from[0], height, from[1]]];
  let t = 0,
    travel = 0,
    h = height,
    up = velocity.y,
    pace = speed;
  let lands = Infinity;
  // A fixed barrier stops the horizontal motion. Find the crossing within the segment.
  let stopped = false;
  const append = (seconds: number, metres: number, y: number) => {
    const at = (d: number): GroundSpot => [from[0] + dir[0] * d, from[1] + dir[1] * d];
    const last = points[points.length - 1]!;
    if (seconds * TICKS <= last[0] + 1e-9) return;
    if (!stopped && roomAt(at(metres), weather?.park) < 0) {
      let lo = hypot(last[1] - from[0], last[3] - from[1]),
        hi = metres;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (roomAt(at(mid), weather?.park) < 0) hi = mid;
        else lo = mid;
      }
      stopped = true;
      travel = lo;
      lands = Math.min(lands, seconds * TICKS);
    }
    const [x, z] = at(stopped ? travel : metres);
    points.push([seconds * TICKS, keep(x, 3), keep(Math.max(y, 0), 3), keep(z, 3)]);
  };
  for (let hop = 0; hop < 3; hop++) {
    const end = (up + Math.sqrt(up * up + 2 * GRAVITY * h)) / GRAVITY;
    const sample = (s: number) =>
      append(t + s, travel + s * pace, h + s * (up - (GRAVITY * s) / 2));
    for (let s = 0.06; s < end; s += 0.06) sample(s);
    sample(end);
    if (!stopped) travel += pace * end;
    t += end;
    lands = Math.min(lands, t * TICKS);
    h = 0;
    if (stopped) break;
    // Lose vertical speed on the bounce and horizontal speed on the dirt.
    up = (GRAVITY * end - up) * HOP;
    pace *= 0.68;
    if (up < 0.6 || hop === 2) break;
  }
  if (!stopped) {
    pace = Math.min(12, pace);
    const stop = pace / FRICTION;
    for (let s = 0.1; s < stop && !stopped; s += 0.1)
      append(t + s, travel + s * (pace - (FRICTION * s) / 2), 0);
    if (!stopped) append(t + stop, travel + (pace * stop) / 2, 0);
  }
  const path: BallPath = {
    startTick,
    points,
    lands,
    leaves: null,
    ...(targetSeconds === undefined ? {} : { arrives: targetSeconds * TICKS }),
  };
  return weather && speed > 0 && lands > 0 ? adjustThrow(path, weather, dir, speed, TICKS) : path;
};

export interface Loose {
  weather?: Weather;
  physics?: BatPhysics;
  /** Whoever it can strike next. Only for a real ball. */
  people?: readonly Thing[];
}

const NO_SPIN = { x: 0, y: 0, z: 0 };
/** A ball that somebody touched and doesn't have: out of a glove or a hand, or off a body. */
export const looseFlight = (
  from: GroundSpot,
  height: number,
  velocity: Vector,
  startTick: number,
  { weather, physics, people }: Loose,
): BallPath =>
  physics?.flyBall
    ? movedLoose(
        physics.flyBall,
        { from, height, velocity, spin: NO_SPIN },
        { startTick, weather, ticks: TICKS, people },
      )
    : freeFlight(from, height, velocity, startTick, weather);

interface ThrowIn {
  weather?: Weather;
  physics?: BatPhysics;
  /** Of the ball at the target, in metres. */
  targetHeight?: number;
  releaseHeight?: number;
  /** Ticks to work out once it has arrived. `wholeThrow` does the rest. All of it when absent. */
  after?: number;
}

/** A throw at chest height. `offLine` is how far beside the target it goes, in metres. */
export const thrownPath = (
  from: GroundSpot,
  to: GroundSpot,
  speed: number,
  offLine: number,
  startTick: number,
  { weather, targetHeight, releaseHeight = 1.2, physics, after }: ThrowIn = {},
): BallPath => {
  const dx = to[0] - from[0];
  // Dropped where the thrower stands, it still has to go some way.
  const dz = dx === 0 && to[1] === from[1] ? -0.5 : to[1] - from[1];
  const far = Math.max(0.5, hypot(dx, dz));
  const aimX = dx / far - (dz / far) * (offLine / far);
  const aimZ = dz / far + (dx / far) * (offLine / far);
  const length = hypot(aimX, aimZ);
  const hang = throwTime(far, speed);
  const dir: GroundSpot = [aimX / length, aimZ / length];
  if (targetHeight !== undefined && physics?.flyBall) {
    const aim = { from, height: releaseHeight, dir, far, at: targetHeight, seconds: hang };
    const following = { startTick, weather, ticks: TICKS, toward: { dir, far }, after };
    return movedLoose(physics.flyBall, throwFor(aim), following);
  }
  if (targetHeight !== undefined) {
    const y = (GRAVITY * hang) / 2 + (targetHeight - releaseHeight) / hang;
    return freeFlight(
      from,
      releaseHeight,
      { x: (dir[0] * far) / hang, y, z: (dir[1] * far) / hang },
      startTick,
      weather,
      hang,
    );
  }
  const park = ownPark(weather?.park);
  const path = trace(
    {
      from,
      dir,
      hang,
      carry: far,
      peak: (GRAVITY * hang * hang) / 8,
      roll: 12,
      wall: park
        ? roomAhead(from, dir, far + 14, park)
        : Math.max(far, roomAhead(from, dir, far + 14)),
    },
    startTick,
  );
  return weather ? adjustThrow(path, weather, dir, far / hang, TICKS) : path;
};

/** A ball rolling free: a pitch that got past the catcher, or one that was bobbled. */
export const loosePath = (
  side: number,
  speed: number,
  startTick: number,
  from: GroundSpot = [0, 1.75],
  park?: Ballpark,
  physics?: BatPhysics,
): BallPath => {
  const dir: GroundSpot = [sin(side), cos(side)];
  if (physics?.flyBall) {
    const velocity = { x: dir[0] * speed, y: 0, z: dir[1] * speed };
    const spin = { x: velocity.z / RADIUS, y: 0, z: -velocity.x / RADIUS };
    // Nobody feels the wind on a ball that rolls.
    const weather = park && { wind: [0, 0] as GroundSpot, celsius: MILD, park };
    return movedLoose(
      physics.flyBall,
      { from, height: 0, velocity, spin },
      { startTick, weather, ticks: TICKS },
    );
  }
  const wall = roomAhead(from, dir, 14, park);
  return trace({ from, dir, hang: 0, carry: 0, peak: 0, roll: speed, wall }, startTick);
};
