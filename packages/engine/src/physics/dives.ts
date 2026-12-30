import type { BallPath, FielderNow, FieldSkid, GroundSpot, Weather } from "../contract";
import { clamp, hypot } from "../math";
import type { Dice } from "../random";
import { ballAt, freeFlight, TICKS } from "./ball";
import type { BatPhysics } from "./batPhysics";
import { insidePark } from "./field";
import { gloveContact } from "./glove";
import { REACH } from "./move";
import { closingOf, gloveAt } from "./pocket";
import { slideFriction } from "./surface";

const G = 9.81;

/** Push off once. A player running through the catch can lead with a knee.
 * A lateral reach needs the full dive. Neither can then steer in mid-air. */
export const leaveFeet = (f: FielderNow, at: GroundSpot): FieldSkid["kind"] => {
  const x = at[0] - f.x,
    z = at[1] - f.z;
  const distance = hypot(x, z);
  if (distance < 0.01) return "slide";
  const along = (x * f.vx + z * f.vz) / distance;
  if (along > 3 && along >= 0.65 * hypot(f.vx, f.vz)) return "slide";
  // The last stride supplies a modest impulse along the chosen line.
  const push = Math.min(1.4, distance / 0.25, Math.max(0, f.speed - along));
  f.vx += (push * x) / distance;
  f.vz += (push * z) / distance;
  return "dive";
};

/** Estimate the normal landing impulse from the fall of the centre of mass.
 * The braking impulse cannot exceed friction times that impulse. Once down,
 * a player can brace with the free hand and cleats before getting up. */
export function groundFielder(
  f: FielderNow,
  tick: number,
  weather?: Weather,
  body?: BatPhysics["body"],
): FieldSkid {
  const kind = f.lunge?.kind ?? "dive";
  const mu = slideFriction(weather, [f.x, f.z]);
  const speed = hypot(f.vx, f.vz);
  // The slide profile includes a knee and hip landing. Diving chest first
  // still needs its own entry velocity and cannot use that profile.
  const fall =
    kind === "slide" ? (body?.landing ?? Math.sqrt(2 * G * 0.27)) : Math.sqrt(2 * G * 0.62);
  const remaining = Math.max(0, speed - mu * fall);
  if (speed > 0) {
    f.vx = remaining ? (f.vx * remaining) / speed : 0;
    f.vz = remaining ? (f.vz * remaining) / speed : 0;
  }
  const brace = kind === "slide" ? 0.28 : 0.44;
  const stop = remaining / (mu * G);
  const kneeTime = Math.max(brace, (remaining - 1.2) / (mu * G));
  return {
    kind,
    knees: tick + Math.ceil(kneeTime * TICKS),
    stand: tick + Math.ceil((Math.max(stop, kneeTime) + (kind === "slide" ? 0.3 : 0.48)) * TICKS),
  };
}

/** Integrate one grounded tick, including a stop part way through it. */
export function skidFielder(f: FielderNow, weather?: Weather) {
  const speed = hypot(f.vx, f.vz);
  if (!speed) return;
  const brake = slideFriction(weather, [f.x, f.z]) * G;
  const dt = Math.min(1 / TICKS, speed / brake);
  const remaining = Math.max(0, speed - brake / TICKS);
  const time = 0.5 * (1 + remaining / speed) * dt;
  const to: GroundSpot = [f.x + f.vx * time, f.z + f.vz * time];
  const [x, z] = insidePark(to, weather?.park);
  f.ran += hypot(x - f.x, z - f.z);
  f.x = x;
  f.z = z;
  // Stop a skid at the padding, without integrating through it on the next tick.
  const retained = x === to[0] && z === to[1] ? remaining / speed : 0;
  f.vx = retained ? f.vx * retained : 0;
  f.vz = retained ? f.vz * retained : 0;
}

/** A grounded throw loses leg drive. For long relays it pays to get up. */
export const kneeThrow = (f: FielderNow, tick: number, metres: number) =>
  !!f.skid && tick >= f.skid.knees && tick < f.skid.stand && metres <= 42;

export const KNEE_SPEED = 0.78;

/** The pocket can meet a ball before it lands and still fail to hold it.
 * The player's reach, approach and skill vary the hand's placement, measured
 * in metres. Rapier tests that offset against the moving rounded pocket. */
export function diveContact(
  physics: BatPhysics,
  f: FielderNow,
  path: BallPath,
  touchTick: number,
  far: number,
  difficulty: number,
  dice: Dice,
) {
  const at = ballAt(path, touchTick);
  const age = touchTick - path.startTick;
  const dt = age > path.lands ? Math.min(1, age - path.lands) : 1;
  const before = ballAt(path, touchTick - dt);
  const incoming = {
    x: ((at.x - before.x) * TICKS) / dt,
    y: ((at.height - before.height) * TICKS) / dt,
    z: ((at.z - before.z) * TICKS) / dt,
  };
  const hand = { x: f.vx, y: 0, z: f.vz };
  const { standing, dive } = REACH;
  const reach = clamp((far - standing.reach) / (dive.reach - standing.reach), 0, 1);
  const spread = (0.045 + 0.07 * reach) * difficulty;
  const offset = (key: string) => spread * dice.normal(key, f.spot, f.lunge!.until);
  const across = offset("diveSide");
  // The palm cannot drop any farther once its heel drags along the surface.
  const high = Math.max(offset("diveHeight"), 0.045 - at.height);
  const contact = gloveContact(physics, incoming, hand, across, high, {
    glove: gloveAt(f.spot),
    fingers: closingOf(difficulty, dice.normal("diveCloses", f.spot, f.lunge!.until)),
  });
  if (contact.kind !== "held") return contact;
  // Estimate how firmly the glove will have to close at impact. Model grip as
  // the relative speed the leather can absorb, lower on an off-centre catch.
  const offsetFromPocket = hypot(across, Math.max(0, Math.abs(high) - 0.045));
  const grip = (5.6 - 21 * offsetFromPocket) / clamp(difficulty, 0.65, 1.4);
  // A bent elbow absorbs some of the impact, especially on a knee-first slide.
  const shock =
    Math.sqrt(2 * G * Math.max(0, at.height - 0.04)) * (f.lunge?.kind === "slide" ? 0.58 : 0.78);
  return { kind: "pocket" as const, grip, shock };
}

/** Until the glove closes, keep the visible ball in the descending pocket.
 * Only use motion already observed at first touch. */
export function closingGlove(
  f: FielderNow,
  path: BallPath,
  tick: number,
  touchTick: number,
  foul: boolean,
  impact: { grip: number; shock: number },
  weather?: Weather,
): BallPath {
  const at = ballAt(path, touchTick);
  const duration = clamp(Math.round(TICKS * Math.sqrt((2 * at.height) / G)), 2, 9);
  f.pocket = {
    touchTick,
    foul,
    tagged: [],
    landing: tick + duration,
    grip: impact.grip,
    shock: impact.shock,
  };
  const glide = { ...f };
  for (let i = 0; i < duration; i++) skidFielder(glide, weather);
  const [x, z] = insidePark([at.x + glide.x - f.x, at.z + glide.z - f.z], weather?.park);
  return {
    startTick: tick,
    leaves: null,
    lands: duration + 1,
    points: [
      [0, at.x, at.height, at.z],
      [duration, x, Math.min(at.height, 0.04), z],
    ],
  };
}

/** When the heel strikes the dirt, its sliding motion brings a second load
 * across the fingers. The web may hold it, or the ball may kick loose. */
export function landingDrop(
  f: FielderNow,
  path: BallPath,
  weather?: Weather,
): BallPath | undefined {
  const { shock, grip, landing } = f.pocket!;
  const at = ballAt(path, landing);
  const drag = slideFriction(weather, [at.x, at.z]) * hypot(f.vx, f.vz);
  const kick = hypot(shock, drag) - grip;
  if (kick <= 0) return;
  return freeFlight(
    [at.x, at.z],
    at.height,
    { x: f.vx * 0.7, y: 0.7 + kick, z: f.vz * 0.7 },
    landing,
    weather,
  );
}
