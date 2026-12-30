import type {
  ForcedThrowName,
  Hand,
  PitchFlight,
  PitchKind,
  PlateSpot,
  PlayerId,
  Triple,
  Weather,
} from "../contract";
import { clamp, hypot, PI } from "../math";
import type { Dice } from "../random";
import type { Vector } from "./batPhysics";
import { leavesHand } from "./forcedThrow";
import { add, BALL_MASS, cross, dot, measured, RADIUS, scale } from "./impact";
import { pitchStyle } from "./pitchStyle";

const HALF_WIDTH = 8.5 * 0.0254;

export interface Pitcher3D {
  pitcherId?: PlayerId;
  throws: Hand;
  movement: number;
  heightCm?: number;
  batterHeightCm?: number;
  weather?: Weather;
}

/** The nominal contact plane, half a metre in front of the back point of the plate. */
export const plate = (spot: PlateSpot, heightCm = 183): Vector => ({
  x: spot.x * (HALF_WIDTH + RADIUS),
  y: Math.max(2 * RADIUS, heightCm * 0.01 * (0.4025 + spot.y * 0.1325) + RADIUS * spot.y),
  z: -0.5,
});

/** 2026 ABS. A disc can graze an edge but still miss a corner. Negative means inside.
 * Return the clearance in the umpire's usual units, along the nearest edge or corner normal. */
export const zoneOffset = (centre: Vector, heightCm = 183): number => {
  const height = heightCm * 0.01;
  const dx = Math.abs(centre.x) - HALF_WIDTH;
  const dy = Math.max(0.27 * height - centre.y, centre.y - 0.535 * height);
  const width = HALF_WIDTH + RADIUS;
  const rise = 0.1325 * height + RADIUS;
  const corner = dx > 0 && dy > 0;
  const distance = corner ? hypot(dx, dy) : Math.max(dx, dy);
  const clearance = distance - RADIUS;
  if (Math.abs(clearance) < 1e-12) return 0;
  if (corner) return (clearance * hypot(dx / width, dy / rise)) / distance;
  return clearance / (dx > dy ? width : rise);
};

const INCH = 0.0254;
const FOOT = 12 * INCH;
const RUBBER = 60.5 * FOOT;
const MOUND = 10 * INCH;
const GRAVITY = 9.81;
const DRAG = 0.341;
const MILD = 22.2;

/** Half the air density times cross section per kilogram, dry air at sea level. */
export const airAt = (celsius: number) =>
  (0.5 * 101325 * PI * RADIUS * RADIUS) / (287.05 * (273.15 + celsius) * BALL_MASS);

interface Grip {
  mph: number;
  rpm: number;
  /** Release offset, height and extension in feet. Left-handed pitches reflected to R. */
  x: number;
  height: number;
  extension: number;
  /** Signed horizontal and induced vertical movement in inches. */
  run: number;
  rise: number;
}

/** Statcast, June 13–15 2025. Pitch-weighted means, see docs/realism-pitch.md. */
const GRIP: Record<PitchKind, Grip> = {
  fastball: {
    mph: 94.54,
    rpm: 2317,
    x: -1.929,
    height: 5.819,
    extension: 6.475,
    run: -7.76,
    rise: 15.8,
  },
  sinker: {
    mph: 93.83,
    rpm: 2195,
    x: -2.07,
    height: 5.575,
    extension: 6.402,
    run: -15.44,
    rise: 7.19,
  },
  cutter: { mph: 89.85, rpm: 2387, x: -1.924, height: 5.781, extension: 6.39, run: 2, rise: 8.18 },
  slider: {
    mph: 85.58,
    rpm: 2431,
    x: -1.973,
    height: 5.825,
    extension: 6.39,
    run: 4.3,
    rise: 1.59,
  },
  curveball: {
    mph: 79.56,
    rpm: 2584,
    x: -1.74,
    height: 5.986,
    extension: 6.377,
    run: 9.06,
    rise: -10.89,
  },
  changeup: {
    mph: 85.67,
    rpm: 1768,
    x: -2.079,
    height: 5.708,
    extension: 6.408,
    run: -14.76,
    rise: 4.54,
  },
  splitter: {
    mph: 86.53,
    rpm: 1359,
    x: -1.907,
    height: 5.85,
    extension: 6.611,
    run: -10.7,
    rise: 2.78,
  },
};

const unit = (v: Vector) => scale(v, 1 / Math.sqrt(dot(v, v)));

/** Infer effective transverse spin from the movement, retaining the measured total rpm.
 * The residual is gyrospin about the mean flight direction. See the limits in the data notes. */
const rotation = (
  grip: Grip,
  heading: Vector,
  hand: number,
  movement: number,
  rpmDelta: number,
): Vector => {
  const distance = RUBBER - grip.extension * FOOT - 17 * INCH;
  const bend = hypot(grip.run, grip.rise) * INCH;
  const lift = (2 * bend) / (airAt(MILD) * distance * distance);
  const factor = lift < 0.15 ? lift / 1.5 : (lift - 0.09) / 0.6;
  const total = (grip.rpm * PI) / 30;
  const transverse = Math.min(total, (factor * grip.mph * 0.44704) / RADIUS);
  const gyro = hand * Math.sqrt(total * total - transverse * transverse);
  const axis =
    bend > 0 ? unit(cross(heading, { x: hand * grip.run, y: grip.rise, z: 0 })) : heading;
  const spin = add(scale(axis, transverse), heading, gyro);
  return scale(spin, 1 + 0.007 * clamp(movement, -20, 20) + rpmDelta / grip.rpm);
};

interface Air {
  spin: Vector;
  densityFactor: number;
  windX: number;
  windZ: number;
}

export const acceleration = (v: Vector, height: number, air: Air, cd = DRAG): Vector => {
  // Use the same low-altitude wind profile and lift curve as a batted ball.
  const share = clamp(height / 12, 0, 1);
  const relative = { x: v.x - share * air.windX, y: v.y, z: v.z - share * air.windZ };
  const speed2 = dot(relative, relative);
  const axis = cross(air.spin, relative);
  const length = Math.sqrt(dot(axis, axis));
  const factor = speed2 > 0 ? Math.min(0.6, (RADIUS * length) / speed2) : 0;
  const lift = Math.min(1.5 * factor, 0.09 + 0.6 * factor);
  const magnus = length > 0 ? (air.densityFactor * lift * speed2) / length : 0;
  const drag = -air.densityFactor * cd * Math.sqrt(speed2);
  const a = add(scale(relative, drag), axis, magnus);
  return { x: a.x, y: a.y - GRAVITY, z: a.z };
};

/** Integrate in equal depth steps. Midpoint velocities put the last sample on the requested plane. */
const advance = (start: Vector, initial: Vector, depth: number, steps: number, air: Air) => {
  const dz = depth / steps;
  let velocity = initial;
  let position = start;
  let seconds = 0;
  for (let i = 0; i < steps; i++) {
    const half = (0.5 * dz) / velocity.z;
    const mid = add(velocity, acceleration(velocity, position.y, air), half);
    const dt = dz / mid.z;
    const a = acceleration(mid, position.y + half * velocity.y, air);
    position = add(position, mid, dt);
    velocity = add(velocity, a, dt);
    seconds += dt;
  }
  return { position, velocity, seconds };
};

/** Within-pitcher, within-grip residuals. Order of the Cholesky factor is speed, side,
 * height, extension, rpm. The first deviate is the existing pitch speed draw, not a reroll.
 * See docs/realism-pitch.md for the pooled spread and correlations. */
const variation = (dice: Dice) => {
  const speed = dice.normal("speed");
  const side = dice.normal("pitchRelease", "side");
  const height = dice.normal("pitchRelease", "height");
  const extension = dice.normal("pitchRelease", "extension");
  const spin = dice.normal("pitchRelease", "spin");
  return {
    x: 0.1355 * (0.085 * speed + 0.99638 * side),
    height: 0.0758 * (-0.104 * speed + 0.31899 * side + 0.94203 * height),
    extension: 0.1275 * (0.118 * speed + 0.05216 * side - 0.3008 * height + 0.94492 * extension),
    rpm:
      80.97 *
      (0.263 * speed + 0.00265 * side + 0.01009 * height + 0.03055 * extension + 0.96426 * spin),
  };
};

const vector = ([x, y, z]: Triple): Vector => ({ x, y, z });

/** The flight saves both physical inputs. Quantize them before solving so subsequent
 * reads, even after serialization, use precisely the same ball as the initial delivery. */
const delivery = (flight: PitchFlight, by: Pitcher3D, position: Vector, dice?: Dice) => {
  if (
    Array.isArray(flight.release) &&
    Array.isArray(flight.spin) &&
    flight.release.length === 3 &&
    flight.spin.length === 3 &&
    flight.release.every(Number.isFinite) &&
    flight.spin.every(Number.isFinite) &&
    flight.release[2] > -RUBBER &&
    flight.release[2] < position.z
  )
    return { release: vector(flight.release), spin: vector(flight.spin) };
  const base = GRIP[flight.kind];
  const style = by.pitcherId === undefined ? undefined : pitchStyle(by.pitcherId, flight.kind);
  const grip: Grip = style
    ? {
        x: base.x + style.x,
        height: base.height + style.height,
        extension: base.extension + style.extension,
        mph: base.mph + style.mph,
        rpm: base.rpm + style.rpm,
        run: base.run + style.run,
        rise: base.rise + style.rise,
      }
    : base;
  const hand = by.throws === "R" ? 1 : -1;
  const size = (by.heightCm ?? 183) / 183;
  const delta = dice ? variation(dice) : { x: 0, height: 0, extension: 0, rpm: 0 };
  const start = {
    x: hand * (grip.x * size + delta.x) * FOOT,
    y: MOUND + (grip.height * FOOT - MOUND) * size + delta.height * FOOT,
    z: (grip.extension * size + delta.extension) * FOOT - RUBBER,
  };
  const release = dice ? vector(measured(start)) : start;
  const heading = unit(add(position, release, -1));
  const turn = rotation(grip, heading, hand, by.movement, delta.rpm);
  return { release, spin: dice ? vector(measured(turn)) : turn };
};

/** Steps to the plate of a throw that has to get there by itself, without an aim to correct it. */
const FINE = 48;

/** Radians that a pitcher bends or straightens at most to throw lower or higher. */
const BENDS = 0.08;

interface Forced {
  /** Where he throws it, his miss included. */
  spot: PlateSpot;
  /** How many times as fast as an average pitcher's, for a strong arm or a tired one. */
  pace?: number;
}

/**
 * A pitch that muscles and fingers threw, by somebody who faces and bends so that it comes to `spot`
 * at the plate. Nothing else about the throw changes for that.
 */
export const forcedDelivery = (name: ForcedThrowName, { spot, pace }: Forced, by: Pitcher3D) => {
  const [windX, windZ] = by.weather?.wind ?? [0, 0];
  const wanted = plate(spot, by.batterHeightCm);
  const gripper = by.pitcherId ? { id: by.pitcherId, movement: by.movement } : undefined;
  const from = (facing: number, bow: number) => {
    const faced = { throws: by.throws, gripper, heightCm: by.heightCm, facing, bow, pace };
    const leaves = leavesHand(name, faced);
    const release = { x: leaves.at.x, y: leaves.at.y + MOUND, z: leaves.at.z - RUBBER };
    const densityFactor = airAt(by.weather?.celsius ?? MILD);
    const air = { windX, windZ, spin: leaves.spin, densityFactor };
    const { position } = advance(release, leaves.velocity, -0.5 - release.z, FINE, air);
    return { ...leaves, release, position };
  };
  let [facing, bow] = [0, 0];
  let thrown = from(facing, bow);
  for (let i = 0; i < 4; i++) {
    // The ball turns with the pitcher, about the rubber.
    facing += (wanted.x - thrown.position.x) / RUBBER;
    bow = clamp(bow + (thrown.position.y - wanted.y) / RUBBER, -BENDS, BENDS);
    thrown = from(facing, bow);
  }
  const { position, velocity } = thrown;
  const height = (by.batterHeightCm ?? 183) * 0.01;
  return {
    release: measured(thrown.release),
    spin: measured(thrown.spin),
    speed: Math.sqrt(dot(velocity, velocity)),
    spot: { x: spot.x, y: (position.y - 0.4025 * height) / (0.1325 * height + RADIUS) },
  };
};

/** Solve the release direction for the already sampled command error. Supply dice once at
 * delivery. Bat contact and the umpire use the saved inputs and ignore prior arrival estimates. */
export const pitchAtPlate = (flight: PitchFlight, by: Pitcher3D, dice?: Dice) => {
  const position = plate(flight.spot, by.batterHeightCm);
  const { release, spin } = delivery(flight, by, position, dice);
  const line = add(position, release, -1);
  const [windX, windZ] = by.weather?.wind ?? [0, 0];
  const air = { windX, windZ, spin, densityFactor: airAt(by.weather?.celsius ?? MILD) };
  const aim = { ...line };
  for (let i = 0; i < 3; i++) {
    const initial = scale(unit(aim), flight.speed);
    const end = advance(release, initial, line.z, 12, air);
    aim.x += position.x - end.position.x;
    aim.y += position.y - end.position.y;
  }
  const releaseVelocity = scale(unit(aim), flight.speed);
  const { velocity, seconds } = advance(release, releaseVelocity, line.z, 12, air);
  const crossingStep = advance(position, velocity, -HALF_WIDTH - position.z, 1, air);
  return {
    release,
    releaseVelocity,
    spin,
    position,
    velocity,
    arrives: seconds,
    crosses: seconds + crossingStep.seconds,
    crossing: crossingStep.position,
    outsideBy: zoneOffset(crossingStep.position, by.batterHeightCm),
  };
};
