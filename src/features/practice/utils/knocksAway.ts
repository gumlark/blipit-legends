import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { batSweetSpot, getMotionExit, getMotionInfo, NUDGES } from "@blipit/scene3d/motion";
import { sampleActor, sampleRoot, toLocal, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";

import { bouncesOn } from "./bouncesOn";

/** Where the ball can lie for him to reach it, in his own frame as he stands beside the box. */
const WITHIN = { ahead: [-0.75, 0.05], out: [0.8, 1.4] } as const;
/** Kilograms, of a bat held loosely in one hand what a ball at its end feels, and of the ball. */
const MASS = { bat: 0.6, ball: 0.145 } as const;
/** How much of the speed between them two hard things keep that hardly touch. */
const BOUNCES = 0.5;
/** Metres along the bat from its sweet spot to the end, and across it to its middle. */
const BARREL = { back: -0.35, end: 0.137, radius: 0.033 } as const;
const LOOK = 1 / 960;
/** Seconds before and after the bat should get there in which it may. */
const AROUND = { before: 0.06, after: 0.1 } as const;
/** Longer than anybody waits for the next pitch. */
const WAITS = 600;

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i]!, 0); // prettier-ignore

/** The bat at a moment, to ask for the point of its barrel that is nearest to a ball. */
const barrelAt = (track: ActorTrack, side: "L" | "R", t: number) => {
  const { root, scale, pose } = sampleActor(track, t);
  const { batDir } = pose;
  const sweet = batSweetSpot(pose, side);
  if (!sweet || !batDir) return null;
  return (ball: Vec3): Vec3 => {
    const away = toLocal(root, scale, ball).map((v, i) => v - sweet[i]!);
    const along = Math.max(BARREL.back, Math.min(BARREL.end, dot(away, batDir)));
    return toWorld(root, scale, sweet.map((v, i) => v + batDir[i]! * along) as unknown as Vec3);
  };
};

/**
 * The barrel meets the ball that lies there, and it rolls away as fast as that makes it. A bat that
 * still gets faster catches up with it and pushes once more.
 */
const knocked = (
  track: ActorTrack,
  { side, ball, from, until }: { side: "L" | "R"; ball: Vec3; from: number; until: number },
): BallSegment[] | null => {
  const legs: Extract<BallSegment, { kind: "flight" }>[] = [];
  let at = ball;
  /** Along the ground, metres a second. */
  let speed: Vec3 = [0, 0, 0];
  let since = from;
  const goesTo = (t: number): Vec3 => [at[0] + speed[0] * (t - since), at[1], at[2] + speed[2] * (t - since)]; // prettier-ignore
  const leg = (t1: number) => {
    const to = goesTo(t1);
    legs.push({ t0: since, t1, kind: "flight", from: at, to, accel: [0, 0, 0], continuation: legs.length > 0 }); // prettier-ignore
    at = to;
    since = t1;
  };
  let last = barrelAt(track, side, from);
  for (let t = from + LOOK; t < until; t += LOOK) {
    const here = goesTo(t);
    const now = barrelAt(track, side, t);
    if (!now || !last) return null;
    const [bat, was] = [now(here), last(here)];
    last = now;
    const off = here.map((v, i) => v - bat[i]!);
    const apart = Math.hypot(...off);
    if (apart > BARREL.radius + BALL_RADIUS) continue;
    const push = off.map((v) => v / apart);
    const comes = dot(push, bat.map((v, i) => (v - was[i]!) / LOOK - speed[i]!)); // prettier-ignore
    if (comes <= 0) continue;
    // The ground is in the way of whatever would push it down.
    const flat = Math.hypot(push[0]!, push[2]!);
    const kick = ((1 + BOUNCES) * comes) / (flat ** 2 + MASS.ball / MASS.bat);
    if (Math.hypot(...speed) > 0) leg(t);
    since = t;
    speed = [speed[0] + kick * push[0]!, 0, speed[2] + kick * push[2]!];
  }
  if (Math.hypot(...speed) === 0) return null;
  leg(until);
  return [...legs, ...bouncesOn(legs.at(-1)!)];
};

const isPlunk = (motion: string) => motion.startsWith("bat_plunked");
const comesBack = (motion: string) => motion === "bat_nudge" || motion === "bat_step_in";

/** When a hitter who got hit is back in the box; null for everybody else. */
export const isBackAt = ({ segments }: ActorTrack): number | null => {
  const hit = segments.findLastIndex(({ motion }) => isPlunk(motion));
  if (hit < 0) return null;
  return segments.slice(hit).find(({ motion }) => comesBack(motion))?.t1 ?? null;
};

/**
 * Somebody who got hit takes no base in practice: once it stops hurting he steps back in. A ball
 * that lies at his feet would be there for the rest of the round, so he knocks it away first.
 */
export const shakesItOff = (
  track: ActorTrack,
  ball: BallSegment[],
): { track: ActorTrack; ball: BallSegment[]; touchedAt: number | null } => {
  const hit = track.segments.findLast(({ motion }) => isPlunk(motion));
  const lies = ball.at(-1);
  if (!hit || lies?.kind !== "dead") return { track, ball, touchedAt: null };
  const { side, style } = hit.params;
  const from = hit.t1;
  const here = sampleRoot(track, from);
  const scale = track.physique.height;
  const [x, y, z] = toLocal(here, scale, lies.at);
  const mirror = side === "L" ? -1 : 1;
  const [ahead, out] = [x * mirror, z];
  const isNear =
    ahead > WITHIN.ahead[0] &&
    ahead < WITHIN.ahead[1] &&
    out > WITHIN.out[0] &&
    out < WITHIN.out[1];
  const motion = isNear && lies.t0 < from ? "bat_nudge" : "bat_step_in";
  const target: Vec3 = [x + NUDGES[0] * mirror, y + NUDGES[1], z + NUDGES[2]];
  const params = motion === "bat_nudge" ? { side, style, target } : { side, style };
  const { duration, markers } = getMotionInfo(motion, params);
  const until = from + duration;
  const exit = getMotionExit(motion, params);
  const back = toWorld(here, scale, [exit.x, 0, exit.z]);
  const steps: ActorTrack = {
    ...track,
    path: [
      ...track.path.filter(({ t }) => t <= from),
      { t: until, at: here.at, yaw: here.yaw },
      { t: until, at: [back[0], back[2]], yaw: here.yaw },
    ],
    segments: [
      ...track.segments.filter(({ t0 }) => t0 < from),
      { t0: from, t1: until, motion, offset: 0, params },
      { t0: until, t1: until + WAITS, motion: "bat_stance", offset: 0, params: { side, style } },
    ],
    reaches: track.reaches.filter(({ t }) => t < from),
    // In a game he drops it on the way to first.
    equipment: { ...track.equipment, batUntil: Infinity },
  };
  if (motion !== "bat_nudge") return { track: steps, ball, touchedAt: null };
  const touch = from + markers.touch!;
  const away = knocked(steps, {
    side,
    ball: lies.at,
    from: touch - AROUND.before,
    until: touch + AROUND.after,
  });
  if (!away) return { track: steps, ball, touchedAt: null };
  const touchedAt = away[0]!.t0;
  return { track: steps, ball: [...ball.slice(0, -1), { ...lies, t1: touchedAt }, ...away], touchedAt }; // prettier-ignore
};
