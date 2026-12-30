import type { GroundPoint, Vec3 } from "../../field/geometry";
import { BALL_RADIUS } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import { chalkAway, surfaceAt } from "../../field/playingSurface";
import { ANKLE_HEIGHT } from "../../motion/skeleton";
import type { MotionName } from "../../motion/types";
import { sampleActor, sampleBall, sampleRoot, stepsOf, toWorld } from "../../timeline/sampling";
import type { ActorTrack, BallSegment, BigNetTouch, PlayScript } from "../../timeline/types";

/** Dust or chalk that something knocks loose. The same play always raises the same ones. */
export interface Puff {
  t: number;
  at: Vec3;
  /** Metres a second over the ground that it is thrown along with. */
  along: GroundPoint;
  /** 0, hardly to be seen, to 1, a hard slide. */
  force: number;
  chalk: boolean;
  /** Thrown up by a shoe: a small, thick burst. */
  shoe?: boolean;
}

/** What a cleat, a hop or a rolling ball leaves pressed into the dirt. */
export interface Mark {
  t: number;
  at: GroundPoint;
  /** Which way it runs, as an actor's yaw. */
  yaw: number;
  /** Metres. */
  long: number;
  wide: number;
  /** 0, hardly to be seen, to 1. */
  deep: number;
  /** A shoe leaves its studs in it. */
  cleat: boolean;
}

interface Raised {
  puffs: Puff[];
  marks: Mark[];
}

type Played = Pick<PlayScript, "actors" | "ball"> & Partial<Pick<PlayScript, "inNet">>;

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

/** What a ball raises that comes down there at that speed, if anything. */
const landing = (t: number, [x, , z]: Vec3, [vx, vy, vz]: Vec3): Puff[] => {
  const surface = surfaceAt([x, z]);
  if (surface === "grass" || -vy < HOP.least) return [];
  return [
    {
      t,
      at: [x, groundHeight(x, z), z],
      along: [vx * 0.06, vz * 0.06],
      force: 0.25 + 0.5 * clamp01((-vy - HOP.least) / (HOP.hard - HOP.least)),
      chalk: surface === "chalk",
    },
  ];
};

/** Seconds between two looks at a ball that the net itself lets fall. */
const LOOK = 1 / 120;

const drops = ({ t: t0, falls }: BigNetTouch, { from, until }: Span): Puff[] => {
  const puffs: Puff[] = [];
  const isDown = ([x, y, z]: Vec3) => y - BALL_RADIUS - groundHeight(x, z) < 0.03;
  for (let n = Math.max(1, Math.floor((from - t0) / LOOK)); t0 + n * LOOK < until; n++) {
    if (t0 + n * LOOK < from) continue;
    const [was, is] = [falls!((n - 1) * LOOK), falls!(n * LOOK)];
    if (!isDown(is) || isDown(was)) continue;
    const before = falls!(Math.max(0, (n - 2) * LOOK));
    const speed = was.map((v, i) => (v - before[i]!) / LOOK) as unknown as Vec3;
    puffs.push(...landing(t0 + n * LOOK, is, speed));
  }
  return puffs;
};

const hops = (ball: readonly BallSegment[], { from, until }: Span): Puff[] =>
  ball.flatMap((segment, i): Puff[] => {
    const next = ball[i + 1];
    if (segment.t1 < from || segment.t1 >= until) return [];
    if (segment.kind !== "flight" || (next?.kind !== "flight" && next?.kind !== "roll")) return [];
    // A recorded arc comes in several pieces, and only a hop sends the ball back up.
    if (next.kind === "flight" && speedOf(next, "start")[1] <= 0) return [];
    const [x, y, z] = segment.to;
    if (y - BALL_RADIUS - groundHeight(x, z) > JOINED) return [];
    return landing(segment.t1, segment.to, speedOf(segment, "end"));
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
/** Metres a second of somebody who runs. */
const RUNNING = 3;
/** Metres a second, each second, of the hardest start, stop or turn. */
const HARD = 7;
/** Seconds from the landing of a running step to when that shoe leaves the ground again. */
const STANCE = 0.12;
const FEET = ["footL", "footR"] as const;

/** A runner's steps that land on a line, in one piece of the play. */
const chalkSteps = (track: ActorTrack, piece: number): Puff[] => {
  const fromLine = (t: number) => chalkAway(sampleRoot(track, t).at);
  // Nobody runs faster than 10 meters a second.
  if (fromLine((piece + 0.5) * PIECE) > STRIDE + PIECE * 5) return [];
  const puffs: Puff[] = [];
  let before: ReturnType<typeof sampleActor> | null = null;
  for (let n = 0; n < LOOKS; n++) {
    const t = (piece + n / LOOKS) * PIECE;
    if (sampleRoot(track, t).speed < RUNNING || fromLine(t) > STRIDE) {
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

/** Radians a second that somebody turns about then, times the speed: how hard a cut is. */
const cutAt = (track: ActorTrack, t: number, speed: number): number => {
  const [was, is] = [sampleRoot(track, t - 0.15).yaw, sampleRoot(track, t + 0.15).yaw];
  return (Math.abs(Math.atan2(Math.sin(is - was), Math.cos(is - was))) / 0.3) * speed;
};

/** What each step on a journey asks of the legs, 0 to 1, and how fast it is, as a share of the fastest. */
const strides = (track: ActorTrack, { from, until }: Span) => {
  // The parts of one journey share its steps, which count once.
  const steps = new Set(
    track.segments.flatMap((segment) =>
      segment.t0 >= until || segment.t1 + STANCE <= from ? [] : stepsOf(track, segment),
    ),
  );
  return [...steps]
    .filter(({ t }) => t + STANCE >= from && t < until)
    .map(({ t, speed, push }) => ({
      t,
      speed,
      push,
      share: clamp01(Math.hypot(push, cutAt(track, t, speed)) / HARD),
      fast: clamp01(speed / FASTEST),
    }));
};

/**
 * Dirt thrown behind where a runner pushes off, and ahead where he pulls up. It takes the place from
 * the journey and not from the legs: a cloud is wider than the difference, and legs are slow to work out.
 */
const kicked = (track: ActorTrack, span: Span): Puff[] =>
  strides(track, span).flatMap(({ t, speed, push, share, fast }): Puff[] => {
    const { at, yaw } = sampleRoot(track, t);
    if (surfaceAt(at) !== "dirt") return [];
    // Off the toes when he goes, and off the heels when he stops.
    const brakes = push < -HARD / 3 && t >= span.from;
    const pushes =
      t + STANCE < span.until && t + STANCE >= span.from && (speed >= RUNNING || share > 0.6);
    return [
      ...(brakes ? [{ when: t, way: 1 }] : []),
      ...(pushes ? [{ when: t + STANCE, way: -1 }] : []),
    ].map(({ when, way }) => {
      const far = way * Math.min(1, 0.25 + fast);
      return {
        t: when,
        at: [at[0], groundHeight(...at), at[1]],
        along: [Math.sin(yaw) * far, Math.cos(yaw) * far],
        // Never as much as a slide raises.
        force: Math.min(0.3, 0.1 + 0.2 * share + 0.08 * fast),
        chalk: false,
        shoe: true,
      };
    });
  });

/** A mark under each shoe that comes down on the dirt, just where the legs put it. */
const cleats = (track: ActorTrack, span: Span): Mark[] =>
  strides(track, span).flatMap(({ t, share, fast }): Mark[] => {
    if (t < span.from || surfaceAt(sampleRoot(track, t).at) === "grass") return [];
    const { root, scale, pose } = sampleActor(track, t);
    const foot = pose.footL[1] <= pose.footR[1] ? pose.footL : pose.footR;
    const [x, , z] = toWorld(root, scale, foot);
    if (surfaceAt([x, z]) !== "dirt") return [];
    const deep = 0.25 + 0.45 * share + 0.3 * fast;
    return [
      { t, at: [x, z], yaw: root.yaw, long: 0.29 * scale, wide: 0.11 * scale, deep, cleat: true },
    ];
  });

/** Metres between the pieces of the line that a rolling ball leaves. */
const ROLL_STEP = 0.12;

/** The ball's own marks: a dent where it hops, and a faint line where it rolls. */
const tracks = (ball: readonly BallSegment[], { from, until }: Span, raised: Raised): void => {
  for (const segment of ball) {
    if (segment.t1 < from || segment.t0 >= until) continue;
    if (segment.kind === "flight") {
      const [x, y, z] = segment.to;
      if (segment.t1 >= until || y - BALL_RADIUS - groundHeight(x, z) > JOINED) continue;
      if (surfaceAt([x, z]) === "grass") continue;
      const [vx, vy, vz] = speedOf(segment, "end");
      if (-vy < 0.5) continue;
      const hard = clamp01(-vy / HOP.hard);
      const size = { long: 0.07 + 0.012 * Math.min(8, Math.hypot(vx, vz) / 3), wide: 0.06 };
      const yaw = Math.atan2(vx, vz);
      raised.marks.push({ t: segment.t1, at: [x, z], yaw, ...size, deep: 0.45 + 0.55 * hard, cleat: false }); // prettier-ignore
    } else if (segment.kind === "roll") {
      const [dx, dz] = [segment.to[0] - segment.from[0], segment.to[2] - segment.from[2]];
      const far = Math.hypot(dx, dz);
      const count = Math.ceil(far / ROLL_STEP);
      const span = segment.t1 - segment.t0;
      for (let n = 0; n < count; n++) {
        const t = segment.t0 + ((n + 0.5) / count) * span;
        if (t < from || t >= until) continue;
        const [x, , z] = sampleBall({ ball: [segment] } as unknown as PlayScript, t)!;
        if (surfaceAt([x, z]) === "grass") continue;
        const size = { long: (far / count) * 1.15, wide: 0.035 };
        raised.marks.push({ t, at: [x, z], yaw: Math.atan2(dx, dz), ...size, deep: 0.4, cleat: false }); // prettier-ignore
      }
    }
  }
};

const known = new WeakMap<Played, Map<number, Raised>>();

const pieceOf = (script: Played, n: number): Raised => {
  let pieces = known.get(script);
  if (!pieces) known.set(script, (pieces = new Map()));
  let raised = pieces.get(n);
  if (!raised) {
    const span = { from: n * PIECE, until: (n + 1) * PIECE };
    // Once the net itself lets the ball fall, that lands elsewhere than the game wrote down.
    const net = script.inNet?.falls ? script.inNet : null;
    raised = {
      puffs: [
        ...hops(script.ball, span).filter(({ t }) => !net || t <= net.t),
        ...(net ? drops(net, span) : []),
        ...script.actors.flatMap((track) => falls(track, span)),
      ],
      marks: [],
    };
    tracks(script.ball, span, raised);
    if (net) raised.marks = raised.marks.filter(({ t }) => t <= net.t);
    for (const track of script.actors)
      raised.puffs.push(...chalkSteps(track, n), ...kicked(track, span));
    // The net is worked out while it is watched. Until then nobody knows what comes down.
    const isWhole = !net?.known || net.t + net.known() >= span.until;
    if (isWhole) pieces.set(n, raised);
  }
  return raised;
};

const between = <K extends keyof Raised>(script: Played, kind: K, from: number, until: number) => {
  const found: Raised[K][number][] = [];
  for (let n = Math.max(0, Math.floor(from / PIECE)); n * PIECE <= until; n++)
    for (const one of pieceOf(script, n)[kind])
      if (one.t >= from && one.t <= until) found.push(one);
  return found as Raised[K];
};

/**
 * Everything raised from one second of a play up to another. It depends on nothing but the play,
 * so a replay, a pause or a jump to the middle shows the very same.
 */
export const puffsBetween = (script: Played, from: number, until: number): Puff[] =>
  between(script, "puffs", from, until);

const stepped = new WeakMap<Played, Map<number, readonly Mark[]>>();

const cleatsIn = (script: Played, n: number): readonly Mark[] => {
  let pieces = stepped.get(script);
  if (!pieces) stepped.set(script, (pieces = new Map()));
  let marks = pieces.get(n);
  const span = { from: n * PIECE, until: (n + 1) * PIECE };
  if (!marks) pieces.set(n, (marks = script.actors.flatMap((track) => cleats(track, span))));
  return marks;
};

/** Everything that the play has pressed into the dirt by then. */
export const marksUntil = (script: Played, time: number): Mark[] => {
  const marks = between(script, "marks", 0, time);
  for (let n = 0; n * PIECE <= time; n++)
    for (const mark of cleatsIn(script, n)) if (mark.t <= time) marks.push(mark);
  return marks.sort((a, b) => a.t - b.t);
};
