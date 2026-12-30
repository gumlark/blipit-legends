import type { Ballpark, BallSurface, GroundSpot } from "../contract";
import { hypot } from "../math";
import type { Vector } from "./batPhysics";
import {
  alongLine,
  BAG_AT,
  distance,
  intoWall,
  isFair,
  isSurelyIn,
  LEG,
  roomAt,
  validPark,
  wallHeight,
} from "./field";
import { add, cross, dot, RADIUS, scale } from "./impact";
import { moundHeight } from "./mound";
import type { Surface } from "./solid";

interface Segment {
  from: Vector;
  to: Vector;
  velocity: Vector;
  spin: Vector;
  /** A previous ground or wall contact ended the fly. */
  landed: boolean;
  /** Already touched a fair wall or passed a bag on a bound. */
  fair?: boolean;
  park?: Ballpark;
}

interface Contact {
  how: "hop" | "rebound" | "fence" | "bounce" | "foul";
  fraction: number;
  position: Vector;
  velocity: Vector;
  spin: Vector;
}

// Retain the engine's 0.40 and 0.38 normal speeds as grass and wall estimates.
// The soil model uses Cross's nominal values in Dominijanni's bounce study.
// https://tht.fangraphs.com/the-physics-and-timing-of-the-infield-bounce-throw/
// Brosnan et al., Pennbounce, Table 2. Mean speed ratios at 25° and 35°.
// https://plantscience.psu.edu/research/centers/ssrc/documents/pennbounce.pdf
const GROUND: BallSurface = { restitution: 0.4, friction: 0.4, pace: 0.378 };
const DIRT: BallSurface = { restitution: 0.55, friction: 0.4, pace: 0.537 };
export const WALL: BallSurface = { restitution: 0.38, friction: 0.4 };
export const GROUND_OF = { grass: GROUND, dirt: DIRT };
/** A surface of a park, for whoever moves the ball. */
export const surfaceOf = ({ restitution, friction, pace }: BallSurface): Surface => ({
  bounce: restitution,
  grip: friction,
  ...(pace !== undefined && { pace }),
});
const UP: Vector = { x: 0, y: 1, z: 0 };
const FOOT = LEG / 90;
const INERTIA = 0.4;
const GRIP = 1 / (1 + 1 / INERTIA);
const MIN_HOP = 0.7;
const MIN_TEST_SPEED = 31;

/** Approximate the skinned lanes and base cutouts from the engine diamond. */
export const isDirt = (spot: GroundSpot, park?: Ballpark): boolean => {
  const [x, z] = spot;
  const along = alongLine(x, z);
  const across = (-z - Math.abs(x)) * Math.SQRT1_2;
  return (
    moundHeight(x, z) > 0 ||
    (along >= 0 && along <= LEG && Math.abs(across) <= 3 * FOOT) ||
    (along >= LEG - 3 * FOOT && across >= 0 && hypot(x, z + 60.5 * FOOT) <= 95 * FOOT) ||
    distance(spot, BAG_AT[4]) <= 13 * FOOT ||
    distance(spot, BAG_AT[2]) <= 13 * FOOT ||
    distance(spot, BAG_AT[x < 0 ? 3 : 1]) <= 13 * FOOT ||
    (park?.warningTrackWidth !== undefined && roomAt(spot, park) <= park.warningTrackWidth)
  );
};
const groundAt = (spot: GroundSpot, park?: Ballpark): BallSurface => {
  return isDirt(spot, park) ? (park?.dirt ?? DIRT) : (park?.ground ?? GROUND);
};

/**
 * Impulse per kilogram against a fixed surface. Slip includes the velocity
 * of the spinning cover. Cap friction at zero slip to avoid reversing it.
 * Cross, Grip-slip behavior of a bouncing ball, equations 1–7.
 * https://www.physics.sydney.edu.au/~cross/PUBLICATIONS/GripSlip.pdf
 */
const deflect = (segment: Segment, normal: Vector, surface: BallSurface) => {
  const { velocity, spin } = segment;
  const closing = Math.max(0, -dot(velocity, normal));
  const impulse = closing * (1 + surface.restitution);
  const slip = add(add(velocity, normal, closing), cross(spin, normal), -RADIUS);
  const speed = Math.sqrt(dot(slip, slip));
  const tangential = scale(slip, speed ? -Math.min(GRIP, (surface.friction * impulse) / speed) : 0);
  return {
    velocity: add(add(velocity, normal, impulse), tangential),
    spin: add(spin, cross(normal, tangential), -1 / (INERTIA * RADIUS)),
  };
};

/**
 * A yielding surface absorbs more energy than sliding friction alone. Estimate
 * the residual loss at the study midpoint using a unit-speed, unspun strike
 * (normal speed 1/2, forward speed √3/2). Scale it down towards grazing impact.
 * Pennbounce Table 4 discusses penetration at speed. Fade the extra damping
 * below the lowest test speed, rather than using full losses on small hops.
 * Damping forward motion and rolling spin together keeps a gripping ball rolling.
 * The reference angle and extrapolation are model assumptions, not park measurements.
 */
const hop = (segment: Segment, surface: BallSurface) => {
  const result = deflect(segment, UP, surface);
  const { pace, restitution, friction } = surface;
  if (pace !== undefined && pace > 0 && pace <= 1) {
    const forward = Math.sqrt(3) / 2;
    const rigid = forward - Math.min(GRIP * forward, (friction * (1 + restitution)) / 2);
    const target = Math.sqrt(Math.max(0, pace * pace - (restitution * restitution) / 4));
    const { velocity } = segment;
    const speed = Math.sqrt(dot(velocity, velocity));
    const load = Math.min(1, (-2 * velocity.y) / speed) * Math.min(1, speed / MIN_TEST_SPEED);
    const retained = 1 - Math.max(0, 1 - target / rigid) * load;
    result.velocity.x *= retained;
    result.velocity.z *= retained;
    result.spin.x *= retained;
    result.spin.z *= retained;
  }
  if (result.velocity.y < MIN_HOP) result.velocity.y = 0;
  return result;
};

/** First ground or fence event along a single integration step. Engine height zero means down. */
export const environmentImpact = (segment: Segment): Contact | null => {
  const { from, to, velocity, spin, landed } = segment;
  const park = segment.park && validPark(segment.park) ? segment.park : undefined;
  const diff = add(to, from, -1);
  const at = (fraction: number) => add(from, diff, fraction);
  const ground =
    to.y <= 0 && diff.y < 0 && velocity.y < 0 ? Math.max(0, -from.y / diff.y) : Infinity;
  const end = ground <= 1 ? at(ground) : to;
  // A bounding ball can cross either line repeatedly before passing the bag.
  // Judge the crossing itself, including a roll without another impact.
  const pending = landed && !segment.fair && alongLine(from.x, from.z) < LEG;
  if (pending && alongLine(end.x, end.z) >= LEG) {
    const side = Math.sign(end.x);
    const fraction = (LEG * Math.SQRT2 - (side * from.x - from.z)) / (side * diff.x - diff.z);
    const position = at(fraction);
    if (!isFair([position.x, position.z]))
      return { how: "foul", fraction, position, velocity, spin };
  }
  const room = isSurelyIn(end.x, end.z, park) ? Infinity : roomAt([end.x, end.z], park);
  if (room <= RADIUS) {
    const gap = (t: number) => {
      const { x, z } = at(t);
      return roomAt([x, z], park);
    };
    const before = gap(0);
    if (room < before) {
      const crossing = (target: number) => {
        if (before <= target) return 0;
        let lo = 0,
          hi = Math.min(1, ground);
        for (let i = 0; i < 24; i++) {
          const mid = (lo + hi) / 2;
          if (gap(mid) > target) lo = mid;
          else hi = mid;
        }
        return hi;
      };
      const face = crossing(RADIUS);
      const plane = room <= 0 ? crossing(0) : null;
      // Heights already describe clearance beneath the ball. Only the lateral face
      // check uses the radius. A descending fly can dip before crossing the plane.
      const contact = at(face);
      if (contact.y > wallHeight([contact.x, contact.z], park)) {
        if (plane === null) return null;
        const position = at(plane);
        const spot: GroundSpot = [position.x, position.z];
        if (position.y > wallHeight(spot, park)) {
          const how = landed && !pending ? "bounce" : isFair(spot) ? "fence" : "foul";
          return { how, position, fraction: plane, velocity, spin };
        }
      }
      const spot: GroundSpot = [contact.x, contact.z];
      if ((!landed || pending) && !isFair(spot))
        return { how: "foul", position: contact, fraction: face, velocity, spin };
      const [nx, nz] = intoWall(spot, park);
      const normal = { x: -nx, y: 0, z: -nz };
      const result = deflect(segment, normal, park?.wall ?? WALL);
      if (contact.y <= 0 && result.velocity.y < MIN_HOP) result.velocity.y = 0;
      return { how: "rebound", fraction: face, position: contact, ...result };
    }
  }
  if (ground > 1) return null;
  const position = { ...end, y: 0 };
  const spot: GroundSpot = [end.x, end.z];
  // Before either bag the first bounce alone cannot decide fair or foul.
  if (!landed && alongLine(end.x, end.z) >= LEG && !isFair(spot))
    return { how: "foul", fraction: ground, position, velocity, spin };
  const result = hop(segment, groundAt(spot, park));
  return { how: "hop", fraction: ground, position, ...result };
};
