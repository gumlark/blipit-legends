import type { BallPath, BallPoint, GroundSpot, Weather } from "../contract";
import { keep } from "../math";
import { baseball } from "./ballpark";
import type { BatPhysics, Vector } from "./batPhysics";
import { RADIUS } from "./impact";
import { moundHeight } from "./mound";
import { isOutOfPlay } from "./movedPath";
import type { Thing } from "./solid";

/** Ticks between two points of a path in the air, besides the touches. */
const STEP = 5;
/** Seconds of a step while a player works out in his head how to throw. */
const FINE = 0.02;

/**
 * GUESS, radians a second: 1,800 turns a minute of backspin, from a ball that rolls off the fingers.
 * The hand decides it once fielders throw with one.
 */
const BACKSPIN = 188;

/** What a thrower means to do. */
export interface Aim {
  from: GroundSpot;
  /** Of the ball's underside when it leaves the hand, in metres. */
  height: number;
  /** One metre long, along the ground. */
  dir: GroundSpot;
  /** Metres to the target, how high the ball should get there, and after how many seconds. Below
   * the ground means that it bounces first. */
  far: number;
  at: number;
  seconds: number;
}

type Ball = Pick<Aim, "from" | "height"> & { velocity: Vector; spin: Vector };

/** How far and how high a ball gets in still, mild air if nothing stops it. */
const reached = (pace: number, up: number, spin: number, { height, seconds }: Aim) => {
  const { pull } = baseball();
  const steps = Math.max(1, Math.ceil(seconds / FINE));
  const dt = seconds / steps;
  // Along the third-base side of the plate is as good as any direction.
  const turn = { x: -spin, y: 0, z: 0 };
  let [z, y] = [0, height];
  let v = { x: 0, y: up, z: pace };
  for (let i = 0; i < steps; i++) {
    const a = pull(v, Math.max(0, y), turn);
    const half = { x: 0, y: v.y + (a.y * dt) / 2, z: v.z + (a.z * dt) / 2 };
    const b = pull(half, Math.max(0, y + (v.y * dt) / 2), turn);
    z += half.z * dt;
    y += half.y * dt;
    v = { x: 0, y: v.y + b.y * dt, z: v.z + b.z * dt };
  }
  return { far: z, height: y };
};

/** The throw that does it in still, mild air. Wind and weather are the thrower's bad luck. */
export const throwFor = (aim: Aim): Ball => {
  const { from, height, dir, far, at, seconds } = aim;
  let [pace, up] = [far / seconds, (at - height) / seconds + (9.81 * seconds) / 2];
  // Air changes little of a throw, so each round comes several times closer.
  for (let i = 0; i < 4; i++) {
    const now = reached(pace, up, BACKSPIN, aim);
    pace += (far - now.far) / seconds;
    up += (at - now.height) / seconds;
  }
  return {
    from,
    height,
    velocity: { x: dir[0] * pace, y: up, z: dir[1] * pace },
    spin: { x: -dir[1] * BACKSPIN, y: 0, z: dir[0] * BACKSPIN },
  };
};

/**
 * The path of a ball that isn't hit: thrown, or loose after somebody touched it. It can't be foul,
 * so nothing but the park decides where it ends up. In a dugout or among the seats it is dead.
 */
export const movedLoose = (
  flyBall: NonNullable<BatPhysics["flyBall"]>,
  { from: [x, z], height, velocity, spin }: Ball,
  { startTick, weather, ticks, toward, after = Infinity, people }: Following,
): BallPath => {
  const start = { x, y: Math.max(height, moundHeight(x, z)) + RADIUS, z };
  const points: BallPoint[] = [[0, x, start.y - RADIUS, z]];
  const spins: NonNullable<BallPath["spins"]> = [[0, spin.x, spin.y, spin.z]];
  const strikes: NonNullable<BallPath["strikes"]> = [];
  let lands: number | null = null;
  let arrives: number | null = null;
  let leaves: BallPath["leaves"] = null;
  let [before, gone] = [0, 0];
  let stopped = false as boolean;

  flyBall({ position: start, velocity, spin, weather, people }, (moment) => {
    const { seconds, position, spin: turn, down, touch } = moment;
    const tick = seconds * ticks;
    if (toward && arrives === null) {
      const { dir, far } = toward;
      const now = (position.x - x) * dir[0] + (position.z - z) * dir[1];
      if (now >= far) arrives = before + ((tick - before) * (far - gone)) / (now - gone);
      gone = now;
    }
    before = tick;
    const grounded = touch?.kind === "ground";
    if (touch) lands ??= tick;
    if (touch && !grounded) strikes.push({ tick, id: touch.id, kind: touch.kind });
    if (!leaves && isOutOfPlay(moment, weather?.park))
      leaves = { tick: startTick + Math.ceil(tick), how: "outOfPlay" };
    const hill = moundHeight(position.x, position.z);
    const whole = (every: number) => Math.abs(tick / every - Math.round(tick / every)) < 1e-9;
    // Over the mound a few ticks are too long for a straight line between two points.
    if (touch || whole(STEP) || (hill > 0 && whole(1))) {
      const above = grounded || down ? hill : Math.max(hill, position.y - RADIUS);
      points.push([tick, keep(position.x, 3), keep(above, 3), keep(position.z, 3)]);
      if (touch || down) spins.push([tick, keep(turn.x, 3), keep(turn.y, 3), keep(turn.z, 3)]);
    }
    stopped = !down && arrives !== null && tick >= arrives + after && whole(STEP);
    return stopped;
  });
  const end = points[points.length - 1]![0];
  return {
    startTick,
    points,
    spins,
    lands: lands ?? end,
    leaves,
    ...(toward && { arrives: arrives ?? end }),
    ...(strikes.length > 0 && { strikes }),
    ...(stopped &&
      toward && {
        leftHand: { from: [x, z] as const, height, velocity, spin, ...toward },
      }),
  };
};

/** All of a throw that was worked out only until just after it arrived. */
export const wholeThrow = (
  path: BallPath,
  { weather, physics }: { weather?: Weather; physics?: BatPhysics },
  ticks: number,
): BallPath => {
  if (!path.leftHand || !physics?.flyBall) return path;
  const { dir, far, ...ball } = path.leftHand;
  const following = { startTick: path.startTick, weather, ticks, toward: { dir, far } };
  return movedLoose(physics.flyBall, ball, following);
};

interface Following {
  startTick: number;
  weather?: Weather;
  ticks: number;
  /** For a throw: which way its target is, and how far. */
  toward?: Pick<Aim, "dir" | "far">;
  /** Ticks to work out once a throw has arrived. Until it lies still when absent. */
  after?: number;
  /** Whoever else it can strike. */
  people?: readonly Thing[];
}
