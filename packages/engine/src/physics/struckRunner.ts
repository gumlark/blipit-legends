import type { BallPath, GroundSpot, RunnerNow, Weather } from "../contract";
import { ballAt, TICKS } from "./ball";
import type { BatPhysics, Vector } from "./batPhysics";
import { BODY_SURFACES } from "./bodies";
import { HEADGEAR_SURFACES } from "./headgear";
import { RADIUS } from "./impact";
import { movedLoose } from "./movedThrow";
import { fallOf, type RunnerFall, runnerShapes } from "./runnerShapes";
import type { Mover, Surface } from "./solid";
import { touchRunner } from "./tag";

/** What a runner did in the tick that ends now. */
export interface Ran extends Pick<RunnerNow, "down" | "pushed"> {
  id: string;
  from: GroundSpot;
  to: GroundSpot;
  slide?: RunnerNow["slide"];
}

const { trunk, "upper-arm": upperArm, forearm, thigh, shin, foot } = BODY_SURFACES;
const ARM = [upperArm, forearm, forearm];
const LEG = [thigh, shin, foot];
/** In the order of `runnerShapes`: hips to helmet, both arms, both legs. */
const SURFACES: readonly Surface[] = [
  ...[trunk, trunk, trunk, HEADGEAR_SURFACES.helmet],
  ...[...ARM, ...ARM, ...LEG, ...LEG],
];

/** GUESS, seconds in which he runs on as he did. Long before that the ball is out of his way. */
const RUNS_ON = 1;

/** A runner as something hard that moves on. The ball bounces off him, and he doesn't feel it. */
const bodyOf = ({ id, from, to, slide }: Ran, fall: RunnerFall): Mover => {
  const { parts, x, z, side } = runnerShapes({ approach: from, to, slide, fall });
  const turned = (v: Vector): Vector => ({
    x: v.x * x - side * v.z * z,
    y: v.y,
    z: v.x * z + side * v.z * x,
  });
  const [dx, dz] = [(to[0] - from[0]) * TICKS, (to[1] - from[1]) * TICKS];
  return {
    id,
    kind: "runner",
    parts: parts.map(({ start, end, radius }, i) => ({
      shape: { kind: "capsule", from: turned(start), to: turned(end), radius },
      surface: SURFACES[i]!,
    })),
    poseAt: (seconds) => {
      const gone = Math.min(seconds, RUNS_ON);
      return { position: { x: from[0] + dx * gone, y: 0, z: from[1] + dz * gone } };
    },
  };
};

/**
 * Where a thrown ball goes that strikes a runner in the tick that ends now, or null if it misses him.
 * The new path begins with that tick.
 */
export const offRunner = (
  physics: BatPhysics | undefined,
  path: BallPath,
  tick: number,
  runner: Ran,
  weather?: Weather,
): BallPath | null => {
  const flyBall = physics?.flyBall;
  if (!physics || !flyBall || tick <= path.startTick) return null;
  const [a, b] = [ballAt(path, tick - 1), ballAt(path, tick)];
  const delta = { x: b.x - a.x, y: b.height - a.height, z: b.z - a.z };
  const { from, to, slide } = runner;
  const ball = { from: { x: a.x, y: a.height + RADIUS, z: a.z }, delta };
  const fall = fallOf(runner, tick);
  if (!touchRunner(physics, ball, from, to, slide, 0, 1, from, RADIUS, fall)) return null;
  const since = tick - 1 - path.startTick;
  const [, sx, sy, sz] = path.spins?.reduce((last, row) => (row[0] <= since ? row : last)) ?? [
    0, 0, 0, 0,
  ];
  const body = bodyOf(runner, fall);
  const off = movedLoose(
    (start, see) => flyBall({ ...start, movers: [body] }, see),
    {
      from: [a.x, a.z],
      height: a.height,
      velocity: { x: delta.x * TICKS, y: delta.y * TICKS, z: delta.z * TICKS },
      spin: { x: sx, y: sy, z: sz },
    },
    { startTick: tick - 1, weather, ticks: TICKS },
  );
  return off.strikes?.some(({ id, tick: when }) => id === runner.id && when <= 2) ? off : null;
};
