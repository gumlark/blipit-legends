import type { GroundPoint, Vec3 } from "../../field/geometry";
import { BALL_RADIUS } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import { chalkAway, surfaceAt } from "../../field/playingSurface";
import { ANKLE_HEIGHT } from "../../motion/skeleton";
import type { MotionName } from "../../motion/types";
import { sampleActor, sampleRoot, toWorld } from "../../timeline/sampling";
import type { ActorTrack, BallSegment, PlayScript } from "../../timeline/types";

/** Dust or chalk that something knocks loose. The same play always raises the same ones. */
export interface Puff {
  t: number;
  at: Vec3;
  /** Metres a second over the ground that it is thrown along with. */
  along: GroundPoint;
  /** 0, hardly to be seen, to 1, a hard slide. */
  force: number;
  chalk: boolean;
}

type Played = Pick<PlayScript, "actors" | "ball">;

/** Movements that take somebody down to the ground at speed. */
const FALLS: ReadonlySet<MotionName> = new Set<MotionName>([
  "slide_feet",
  "slide_popup",
  "slide_hook",
  "slide_head",
  "field_slide",
  "field_dive",
  "field_layout",
]);
/** Seconds between two puffs of one slide. */
const TRAIL = 0.07;
/** The hips are this low, in metres, once the body is on the ground. */
const DOWN = 0.42;
/** An ankle this low, in metres, has its foot on the ground. */
const DOWN_FOOT = ANKLE_HEIGHT + 0.03;
const LEAST_SPEED = 1.2;
const FASTEST = 7.5;
/** Vertical speeds, in metres a second, of a hop that raises nothing and of a hard one. */
const HOP = { least: 2, hard: 14 };
const JOINED = 0.1;

const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

type Flight = Extract<BallSegment, { kind: "flight" }>;
/** Metres a second at the start of a flight, or at its end. */
const speedOf = ({ from, to, accel, t0, t1 }: Flight, end: "start" | "end"): Vec3 => {
  const span = Math.max(1e-3, t1 - t0);
  const half = end === "end" ? span / 2 : -span / 2;
  const [x, y, z] = [0, 1, 2].map((n) => (to[n] - from[n]) / span + accel[n] * half);
  return [x, y, z];
};

/** Seconds of the play, with the first and without the last. */
interface Span {
  from: number;
  until: number;
}

const hops = (ball: readonly BallSegment[], { from, until }: Span): Puff[] =>
  ball.flatMap((segment, i): Puff[] => {
    const next = ball[i + 1];
    if (segment.t1 < from || segment.t1 >= until) return [];
    if (segment.kind !== "flight" || (next?.kind !== "flight" && next?.kind !== "roll")) return [];
    // A recorded arc comes in several pieces, and only a hop sends the ball back up.
    if (next.kind === "flight" && speedOf(next, "start")[1] <= 0) return [];
    const [x, y, z] = segment.to;
    if (y - BALL_RADIUS - groundHeight(x, z) > JOINED) return [];
    const [vx, vy, vz] = speedOf(segment, "end");
    const surface = surfaceAt([x, z]);
    if (surface === "grass" || -vy < HOP.least) return [];
    return [
      {
        t: segment.t1,
        at: [x, groundHeight(x, z), z],
        along: [vx * 0.06, vz * 0.06],
        force: 0.25 + 0.5 * clamp01((-vy - HOP.least) / (HOP.hard - HOP.least)),
        chalk: surface === "chalk",
      },
    ];
  });

/** Where the hips are over the ground. During a slide they travel while the root waits. */
const hipsAt = (track: ActorTrack, t: number): Vec3 => {
  const { root, scale, pose } = sampleActor(track, t);
  return toWorld(root, scale, pose.pelvis);
};

const falls = (track: ActorTrack, { from, until }: Span): Puff[] =>
  track.segments.flatMap(({ motion, t0, t1 }): Puff[] => {
    if (!FALLS.has(motion) || t0 >= until || t1 <= from) return [];
    const puffs: Puff[] = [];
    for (let n = 1; t0 + n * TRAIL < Math.min(t1, until); n++) {
      const t = t0 + n * TRAIL;
      if (t < from) continue;
      const [x, y, z] = hipsAt(track, t);
      const last = hipsAt(track, t - TRAIL);
      const way: GroundPoint = [(x - last[0]) / TRAIL, (z - last[2]) / TRAIL];
      const ground = groundHeight(x, z);
      const speed = Math.hypot(...way);
      if (speed < LEAST_SPEED || y - ground > DOWN) continue;
      const surface = surfaceAt([x, z]);
      if (surface === "grass") continue;
      puffs.push({
        t,
        at: [x, ground, z],
        along: [way[0] * 0.3, way[1] * 0.3],
        force: 0.35 + 0.65 * clamp01(speed / FASTEST),
        chalk: surface === "chalk",
      });
    }
    return puffs;
  });

/** A play is looked through in pieces of this many seconds, as it is shown: short, so no picture waits. */
const PIECE = 0.1;
/** Looks at a runner's feet in one piece. */
const LOOKS = 3;
/** A foot comes down no farther than this from the runner. */
const STRIDE = 0.6;
const LEAST_RUN = 3;
const FEET = ["footL", "footR"] as const;

/** A runner's steps that land on a line, in one piece of the play. */
const steps = (track: ActorTrack, piece: number): Puff[] => {
  const fromLine = (t: number) => chalkAway(sampleRoot(track, t).at);
  // Nobody runs faster than 10 meters a second.
  if (fromLine((piece + 0.5) * PIECE) > STRIDE + PIECE * 5) return [];
  const puffs: Puff[] = [];
  let before: ReturnType<typeof sampleActor> | null = null;
  for (let n = 0; n < LOOKS; n++) {
    const t = (piece + n / LOOKS) * PIECE;
    if (sampleRoot(track, t).speed < LEAST_RUN || fromLine(t) > STRIDE) {
      before = null;
      continue;
    }
    const last = before ?? sampleActor(track, t - PIECE / LOOKS);
    const now = (before = sampleActor(track, t));
    const { root, scale, pose } = now;
    for (const foot of FEET) {
      if (pose[foot][1] > DOWN_FOOT || last.pose[foot][1] <= DOWN_FOOT) continue;
      const [x, , z] = toWorld(root, scale, pose[foot]);
      if (surfaceAt([x, z]) !== "chalk") continue;
      puffs.push({
        t,
        at: [x, groundHeight(x, z), z],
        along: [Math.sin(root.yaw) * 0.4, Math.cos(root.yaw) * 0.4],
        force: 0.15,
        chalk: true,
      });
    }
  }
  return puffs;
};

const known = new WeakMap<Played, Map<number, readonly Puff[]>>();

const pieceOf = (script: Played, n: number): readonly Puff[] => {
  let pieces = known.get(script);
  if (!pieces) known.set(script, (pieces = new Map()));
  let puffs = pieces.get(n);
  if (!puffs) {
    const span = { from: n * PIECE, until: (n + 1) * PIECE };
    puffs = [
      ...hops(script.ball, span),
      ...script.actors.flatMap((track) => [...falls(track, span), ...steps(track, n)]),
    ];
    pieces.set(n, puffs);
  }
  return puffs;
};

/**
 * Everything raised from one second of a play up to another. It depends on nothing but the play,
 * so a replay, a pause or a jump to the middle shows the very same.
 */
export const puffsBetween = (script: Played, from: number, until: number): Puff[] => {
  const puffs: Puff[] = [];
  for (let n = Math.max(0, Math.floor(from / PIECE)); n * PIECE <= until; n++)
    for (const puff of pieceOf(script, n)) if (puff.t >= from && puff.t <= until) puffs.push(puff);
  return puffs;
};
