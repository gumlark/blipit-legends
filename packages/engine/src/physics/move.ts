import type { Ballpark, FielderNow, GroundSpot, RunnerNow } from "../contract";
import { clamp, hypot } from "../math";
import { TICKS } from "./ball";
import type { BodyResponse } from "./bodyResponse";
import { isAtFence, LEG } from "./field";

/** Metres a second gained every second. A fielder reads the ball while speeding up; a runner just goes. */
const FIELDER_PICKUP = 4.6;
const RUNNER_PICKUP = 7;
/** Metres a second lost every second when stopping or turning back. */
const BRAKE = 12;
const FIELDER_BRAKE = 24;

/** Seconds to cover a distance, starting at `pace` toward it (below zero is away from it). */
const timeFor = (
  distance: number,
  pace: number,
  top: number,
  pickup: number,
  brake = BRAKE,
): number => {
  if (distance <= 0) return 0;
  if (pace < 0)
    return -pace / brake + timeFor(distance + (pace * pace) / (2 * brake), 0, top, pickup, brake);
  const from = Math.min(pace, top);
  const build = (top * top - from * from) / (2 * pickup);
  if (distance < build) return (Math.sqrt(from * from + 2 * pickup * distance) - from) / pickup;
  return (top - from) / pickup + (distance - build) / top;
};

type Mover = Pick<FielderNow, "x" | "z" | "vx" | "vz" | "speed" | "quick">;

/** Seconds a fielder needs to get within `reach` of a spot, from the way they are moving now. */
export const fielderTime = (f: Mover, to: GroundSpot, reach: number): number => {
  const dx = to[0] - f.x;
  const dz = to[1] - f.z;
  const far = hypot(dx, dz);
  if (far <= reach) return 0;
  const pace = (f.vx * dx + f.vz * dz) / far;
  const { speed, quick = 1 } = f;
  return timeFor(far - reach, pace, speed, FIELDER_PICKUP * quick, FIELDER_BRAKE * quick);
};
/** Metres a fielder covers in the first seconds from a standing start. */
export const fromRest = (seconds: number, top: number): number => {
  const build = top / FIELDER_PICKUP;
  return seconds < build ? (FIELDER_PICKUP * seconds * seconds) / 2 : top * (seconds - build / 2);
};
/** Seconds a runner needs for a distance along the bases, from the pace they have now. */
export const runnerTime = (distance: number, pace: number, top: number, quick = 1): number =>
  timeFor(distance, pace, top, RUNNER_PICKUP * quick, BRAKE * quick);

/** One tick toward a spot, or to a stop. */
export const moveToward = (
  f: FielderNow,
  to: GroundSpot | null,
  body?: BodyResponse,
  wetness = 0,
): void => {
  // Fifty times a second for everyone on the field, so without building any lists.
  const dx = to ? to[0] - f.x : 0;
  const dz = to ? to[1] - f.z : 0;
  const far = hypot(dx, dz);
  // A wet field cuts cleat traction. The wet penalty is a tuning factor,
  // distinct from uniform-on-ground skid friction.
  const grip = body && Number.isFinite(wetness) ? 1 - 0.25 * clamp(wetness, 0, 1) : 1;
  const quick = f.quick ?? 1;
  const brake = quick * (body ? Math.min(FIELDER_BRAKE, body.stop * grip) : FIELDER_BRAKE);
  const drive = quick * (body ? Math.min(FIELDER_PICKUP, body.drive) * grip : FIELDER_PICKUP);
  if (far < 0.05 && hypot(f.vx, f.vz) < Math.min(0.2, brake / TICKS)) {
    f.vx = 0;
    f.vz = 0;
    return;
  }
  // Full speed until the last steps.
  const want = Math.min(f.speed, far / 0.3, body ? Math.sqrt(2 * brake * far) : f.speed);
  const ax = far > 0 ? (dx / far) * want - f.vx : -f.vx;
  const az = far > 0 ? (dz / far) * want - f.vz : -f.vz;
  const change = hypot(ax, az);
  const slows = ax * f.vx + az * f.vz < 0;
  const most = (slows ? brake : drive) / TICKS;
  const share = change > most ? most / change : 1;
  const vx = f.vx + ax * share;
  const vz = f.vz + az * share;
  // Braking across the old heading cannot provide extra acceleration in
  // a new one. Project onto the reachable speed disk on a hard turn.
  const cap = body && slows ? hypot(f.vx, f.vz) + drive / TICKS : Infinity;
  const speed = body && slows ? hypot(vx, vz) : 0;
  const keep = speed > cap ? cap / speed : 1;
  f.vx = vx * keep;
  f.vz = vz * keep;
  f.x += f.vx / TICKS;
  f.z += f.vz / TICKS;
  f.ran += hypot(f.vx, f.vz) / TICKS;
};

/** One tick of a leap: nothing to push off from, so the way they were going is the way they go. */
export const drift = (f: FielderNow): void => {
  f.x += f.vx / TICKS;
  f.z += f.vz / TICKS;
  f.ran += hypot(f.vx, f.vz) / TICKS;
};

export { beginSlide, lineBeside, moveSlide, slideAlong, slidePoint } from "./slide";

/** A runner's pace one tick later: `way` is 1 to go on, -1 to go back, 0 to stop. */
export const nextPace = ({ pace, speed, quick = 1 }: RunnerNow, way: -1 | 0 | 1): number => {
  const slows = way === 0 || pace * way < 0;
  const step = (quick * (slows ? BRAKE : RUNNER_PICKUP)) / TICKS;
  const aim = way * speed;
  return pace < aim ? Math.min(aim, pace + step) : Math.max(aim, pace - step);
};
/** Model a feet-first slide as an unpowered skid with constant friction.
 * The dry infield coefficient and entry time are gameplay approximations.
 * Distances refer to the leading foot, which never jumps ahead on entry. */
const SKID = 0.4 * 9.81;
export const runnerPace = (r: RunnerNow, way: -1 | 0 | 1, gap: number, contested: boolean) => {
  const speed = Math.abs(r.pace);
  // A late throw can't trigger a slide after the last stride. Starting one
  // also requires enough momentum to reach the bag without pushing off again.
  if (
    !r.sliding &&
    contested &&
    way * r.pace > 0 &&
    gap >= 0.75 &&
    gap <= speed * 0.35 &&
    speed * speed > 2 * SKID * gap
  )
    r.sliding = true;
  if (!r.sliding) return nextPace(r, way);
  const slower = speed - SKID / TICKS;
  if (slower <= 0) {
    delete r.sliding;
    return 0;
  }
  return r.pace < 0 ? -slower : slower;
};

/** A right-angle turn on the diamond has limited room. Use a quarter
 * baseline as the effective rounding radius and a = v²/r as the lateral
 * acceleration limit. A slow approach need not shed another fixed percent. */
export const roundBag = (pace: number, quick = 1): number =>
  Math.min(pace, Math.sqrt((quick * RUNNER_PICKUP * LEG) / 4));

/** How far a runner has come, and how fast they go, after running from a standstill. */
export const jumpOff = (
  seconds: number,
  speed: number,
  quick = 1,
): { ran: number; pace: number } => {
  const pickup = RUNNER_PICKUP * quick;
  const time = Math.max(0, seconds);
  const build = speed / pickup;
  return {
    ran: time < build ? (pickup * time * time) / 2 : speed * (time - build / 2),
    pace: clamp(pickup * time, 0, speed),
  };
};
/** Seconds lost on every bag rounded, and the share of the pace that is left. */
export const TURN = { costs: 0.12, keeps: 0.86 };

/** How far a fielder reaches from where they stand, in metres. Height will change these. */
export const REACH = {
  standing: { reach: 1.05, top: 2.4 },
  dive: { reach: 2.45, top: 1.2 },
  leap: { reach: 1.05, top: 3.05 },
  /** With a foot against the fence and the glove over it. */
  fence: { reach: 1.05, top: 3.4 },
  /** A pitcher follows through off balance, so only a ball right at them is theirs. */
  pitcher: { reach: 0.5, top: 2.4 },
} as const;
/** How far someone in a dive or a leap reaches from this spot. */
export const lungeReach = (how: "dive" | "leap", spot: GroundSpot, park?: Ballpark) =>
  how === "leap" && isAtFence(spot, park) ? REACH.fence : REACH[how];
/** Seconds a dive and a leap last. */
export const LUNGE_LASTS = { dive: 0.35, leap: 0.45 };
