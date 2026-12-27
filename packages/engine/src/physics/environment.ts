import type { Ballpark, BallSurface, GroundSpot } from "../contract";
import { clamp, hypot, radians } from "../math";
import type { Vector } from "./batPhysics";
import {
  BAG_AT,
  distance,
  intoWall,
  isFair,
  isSurelyIn,
  LEG,
  roomAt,
  sprayOf,
  wallHeight,
} from "./field";
import { add, cross, dot, RADIUS, scale } from "./impact";

interface Segment {
  from: Vector;
  to: Vector;
  velocity: Vector;
  spin: Vector;
  /** A previous fair ground or wall contact ended the fly. */
  landed: boolean;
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
const WALL: BallSurface = { restitution: 0.38, friction: 0.4 };
const UP: Vector = { x: 0, y: 1, z: 0 };
const FOOT = LEG / 90;
const INERTIA = 0.4;
const GRIP = 1 / (1 + 1 / INERTIA);
const MIN_HOP = 0.7;
const MIN_TEST_SPEED = 31;

const material = (surface: BallSurface | undefined, fallback: BallSurface): BallSurface =>
  surface &&
  surface.restitution >= 0 &&
  surface.restitution <= 1 &&
  Number.isFinite(surface.friction) &&
  surface.friction >= 0
    ? surface
    : fallback;

interface Fence {
  room: number;
  height: number;
  normal?: GroundSpot;
}

/** Use the existing field everywhere unless a test explicitly supplies a fair wall profile. */
const boundary = (spot: GroundSpot, park?: Ballpark): Fence => {
  const sections = park?.fence;
  if (
    sections &&
    isFair(spot) &&
    sections[0]?.[0] === -45 &&
    sections[sections.length - 1]?.[0] === 45
  ) {
    const angle = clamp(sprayOf(spot), -45, 45);
    for (let i = 1; i < sections.length; i++) {
      const [left, near, low] = sections[i - 1]!;
      const [right, far, high] = sections[i]!;
      if (angle > right) continue;
      if (
        !(
          right > left &&
          Math.min(near, far, low, high) > 0 &&
          Number.isFinite(near + far + low + high)
        )
      )
        break;
      const u = (angle - left) / (right - left);
      const [x, z] = spot;
      const r = hypot(x, z);
      const slope = (far - near) / radians(right - left);
      const nx = x + (z * slope) / (r || 1);
      const nz = z - (x * slope) / (r || 1);
      const length = hypot(nx, nz) || 1;
      return {
        room: near + u * (far - near) - r,
        height: low + u * (high - low),
        normal: [nx / length, nz / length],
      };
    }
  }
  return { room: roomAt(spot), height: wallHeight(spot) };
};

/** Approximate the skinned lanes and base cutouts from the engine diamond. */
const groundAt = (spot: GroundSpot, park?: Ballpark): BallSurface => {
  const [x, z] = spot;
  const along = (Math.abs(x) - z) * Math.SQRT1_2;
  const across = (-z - Math.abs(x)) * Math.SQRT1_2;
  const dirt =
    (along >= 0 && along <= LEG && Math.abs(across) <= 3 * FOOT) ||
    (along >= LEG - 3 * FOOT && across >= 0 && hypot(x, z + 60.5 * FOOT) <= 95 * FOOT) ||
    distance(spot, BAG_AT[4]) <= 13 * FOOT ||
    distance(spot, BAG_AT[2]) <= 13 * FOOT ||
    distance(spot, BAG_AT[x < 0 ? 3 : 1]) <= 13 * FOOT ||
    (park?.warningTrackWidth !== undefined && boundary(spot, park).room <= park.warningTrackWidth);
  return dirt ? material(park?.dirt, DIRT) : material(park?.ground, GROUND);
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
  const { from, to, velocity, spin, landed, park } = segment;
  const diff = add(to, from, -1);
  const at = (fraction: number) => add(from, diff, fraction);
  const ground =
    to.y <= 0 && diff.y < 0 && velocity.y < 0 ? Math.max(0, -from.y / diff.y) : Infinity;
  const end = ground <= 1 ? at(ground) : to;
  const wall = park?.fence || !isSurelyIn(end.x, end.z) ? boundary([end.x, end.z], park) : null;
  if (wall && wall.room <= RADIUS) {
    const gap = (t: number) => {
      const { x, z } = at(t);
      return boundary([x, z], park).room;
    };
    const before = gap(0);
    if (wall.room < before) {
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
      const plane = wall.room <= 0 ? crossing(0) : null;
      // Heights already describe clearance beneath the ball. Only the lateral face
      // check uses the radius. A descending fly can dip before crossing the plane.
      const contact = at(face);
      if (contact.y > boundary([contact.x, contact.z], park).height) {
        if (plane === null) return null;
        const position = at(plane);
        const spot: GroundSpot = [position.x, position.z];
        if (position.y > boundary(spot, park).height) {
          const how = landed ? "bounce" : isFair(spot) ? "fence" : "foul";
          return { how, position, fraction: plane, velocity, spin };
        }
      }
      const spot: GroundSpot = [contact.x, contact.z];
      if (!landed && !isFair(spot))
        return { how: "foul", position: contact, fraction: face, velocity, spin };
      const [nx, nz] = boundary(spot, park).normal ?? intoWall(spot);
      const normal = { x: -nx, y: 0, z: -nz };
      const result = deflect(segment, normal, material(park?.wall, WALL));
      if (contact.y <= 0 && result.velocity.y < MIN_HOP) result.velocity.y = 0;
      return { how: "rebound", fraction: face, position: contact, ...result };
    }
  }
  if (ground > 1) return null;
  const position = { ...end, y: 0 };
  const spot: GroundSpot = [end.x, end.z];
  if (!landed && !isFair(spot)) return { how: "foul", fraction: ground, position, velocity, spin };
  const result = hop(segment, groundAt(spot, park));
  return { how: "hop", fraction: ground, position, ...result };
};
