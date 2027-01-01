import { clamp, cos, PI, sin } from "../math";
import type { Vector } from "./batPhysics";
import { add, BAT, cross, dot, freeBat, RADIUS, scale, upright } from "./impact";

// turnedBat.ts, local Y from the lower hand and radius, metres. Preserve the
// return into the cup. The scene asset is 850.5 mm long, wood W is 860 mm.
const TURNED = [
  [-0.075, 0], [-0.075, 0.014], [-0.0742, 0.0195], [-0.072, 0.0232], [-0.0685, 0.0247],
  [-0.0645, 0.0243], [-0.061, 0.0222], [-0.0575, 0.019], [-0.053, 0.0163], [-0.046, 0.0142],
  [-0.036, 0.013], [0.025, 0.0122], [0.085, 0.0122], [0.145, 0.0125], [0.205, 0.0135],
  [0.265, 0.015], [0.32, 0.0174], [0.375, 0.0205], [0.425, 0.0239], [0.475, 0.027],
  [0.52, 0.0294], [0.565, 0.0312], [0.645, 0.0328], [0.725, 0.0329], [0.755, 0.0325],
  [0.7655, 0.031], [0.772, 0.0282], [0.7748, 0.0245], [0.7755, 0.0205], [0.7745, 0.0165],
  [0.769, 0.013], [0.762, 0.008], [0.76, 0],
] as const; // prettier-ignore

type Station = readonly [along: number, radius: number];
export const BAT_PROFILE: readonly Station[] = TURNED.map(([y, radius]) => [
  ((y + 0.075) / 0.8505) * BAT.length,
  radius,
]);

const edges = BAT_PROFILE.slice(1).map(([end, outer], i) => {
  const [start, inner] = BAT_PROFILE[i]!;
  const dx = end - start;
  const dr = outer - inner;
  return { start, inner, dx, dr, square: dx * dx + dr * dr };
});

const HALF_SECTOR = sin(PI / 18) / cos(PI / 18);
const length = (v: Vector) => Math.sqrt(dot(v, v));

interface Motion {
  axial: number;
  radial: number;
  speed: number;
  acceleration: number;
  radialAcceleration: number;
}

/** Earliest possible arrival at a segment's separating plane. In the bat
 * frame the ball can close by at most closing*t + acceleration*t²/2.
 * On the inside of a ring, bound the additional radial displacement
 * of the linear part using sqrt(1+x) <= 1+x/2. Only on the axis
 * itself must we rely on distance/speed alone. */
function safeStep(dx: number, dr: number, distance: number, motion: Motion) {
  const gap = distance - RADIUS;
  if (gap <= 0) return 0;
  const basic = gap / motion.speed;
  if (dr < 0 && !Number.isFinite(motion.radialAcceleration)) return basic;
  const closing = -(dx * motion.axial + dr * motion.radial) / distance;
  const a = motion.acceleration + (dr < 0 ? (-dr / distance) * motion.radialAcceleration : 0);
  if (!a) return closing > 0 ? Math.max(basic, gap / closing) : Infinity;
  const root = Math.sqrt(closing * closing + 2 * a * gap);
  return Math.max(basic, closing >= 0 ? (2 * gap) / (root + closing) : (root - closing) / a);
}

/** In a plane through the axis the closest wood is on one of the lathe
 * segments, including its endpoints. A radius lookup alone misses the cup. */
export function nearestWood(along: number, radial: number, motion?: Motion) {
  let advance = Infinity;
  let distance2 = Infinity;
  let station = 0;
  let radius = 0;
  let edge = 0;
  for (let i = 0; i < edges.length; i++) {
    const { start, inner, dx, dr, square } = edges[i]!;
    const t = clamp(((along - start) * dx + (radial - inner) * dr) / square, 0, 1);
    const x = start + dx * t;
    const r = inner + dr * t;
    const axial = along - x;
    const away = radial - r;
    const d2 = axial * axial + away * away;
    if (motion) advance = Math.min(advance, safeStep(axial, away, Math.sqrt(d2), motion));
    if (d2 < distance2) {
      distance2 = d2;
      station = x;
      radius = r;
      edge = i;
    }
  }
  return { station, radius, edge, advance, distance: Math.sqrt(distance2) };
}

/** Frame translating with the handle. Bound the relative speed by the
 * fastest point on the bat plus the pitch. No fixed time step can certify
 * a miss on a grazing approach. Refine to roundoff before impact so
 * an interval split at contact preserves the incoming surface speed. */
export function sweepWood(
  position: Vector,
  velocity: Vector,
  pivot: Vector,
  spin: Vector,
  axisAt: (time: number) => Vector,
  duration: number,
) {
  const start = add(position, pivot, -1);
  const rate = length(spin);
  const speed = length(velocity) + rate * BAT.length;
  // In rotating coordinates q = R(-wt)(start + vt). Bound |q''| by
  // Coriolis and centripetal terms. The longest arm is at an endpoint.
  const reach = Math.max(length(start), length(add(start, velocity, duration)));
  const acceleration = rate * (2 * length(velocity) + rate * reach);
  const roundoff = 16 * Number.EPSILON * (1 + reach + BAT.length);
  if (!speed) return;
  let time = 0;
  for (let step = 0; step < 128; step++) {
    const axis = axisAt(time);
    const from = add(start, velocity, time);
    const axial = dot(from, axis);
    const across = add(from, axis, -axial);
    const radial = length(across);
    const relative = add(velocity, cross(spin, from), -1);
    const along = dot(relative, axis);
    const transverse = add(relative, axis, -along);
    const near = nearestWood(axial + BAT.pivot, radial, {
      axial: along,
      radialAcceleration: radial ? dot(transverse, transverse) / radial : Infinity,
      radial: radial ? dot(relative, across) / radial : 0,
      speed,
      acceleration,
    });
    const gap = near.distance - RADIUS;
    // A sample boundary belongs to the incoming stroke. A change in
    // velocity at the next sample must not erase the closing impact.
    const boundary = time === duration;
    if (gap <= roundoff) {
      // As in the existing ruling, do not credit a blow through the hands.
      if (near.station < 0.2 || near.distance === 0) return;
      const other = Math.abs(axis.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
      const perpendicular = cross(axis, other);
      const ray =
        radial > 0 ? scale(across, 1 / radial) : scale(perpendicular, 1 / length(perpendicular));
      const arm = add(scale(axis, near.station - BAT.pivot), ray, near.radius);
      const normal = scale(add(from, arm, -1), 1 / near.distance);
      const surfaceVelocity = cross(spin, arm);
      const closing = -dot(add(velocity, surfaceVelocity, -1), normal);
      if (closing <= 0) return;
      // A tangent can approach arbitrarily closely. Confirm a crossing
      // inside the interval before accepting a still-positive separation.
      if (!boundary && gap >= -Number.EPSILON) {
        const probe = Math.min(duration, time + (4 * roundoff) / closing);
        const next = add(start, velocity, probe);
        const direction = axisAt(probe);
        const x = dot(next, direction);
        if (
          nearestWood(x + BAT.pivot, length(add(next, direction, -x))).distance >=
          RADIUS - roundoff
        ) {
          if (probe < duration) return;
          time = duration;
          continue;
        }
      }
      return { time, point: add(pivot, arm), normal, surfaceVelocity, ray, ...near };
    }
    if (boundary) return;
    time = Math.min(duration, time + near.advance);
  }
  // No confirmed closing contact within the iteration budget.
}

/** Only after the lathe has confirmed first contact, solve its impulse
 * on the local tangent face. The box gives Rapier the measured normal,
 * even on the inside of the cup where a thin hull can pick a different
 * face. No box is used in the sweep. Mass and inertia cover the whole bat. */
export function struckWood(
  pivot: Vector,
  axis: Vector,
  spin: Vector,
  touch: NonNullable<ReturnType<typeof sweepWood>>,
) {
  const bat = freeBat(pivot, axis, spin, touch.station);
  const { turn } = bat.pose;
  const inverse = scale(turn, -1);
  const local = (v: Vector) => add(v, cross(inverse, add(cross(inverse, v), v, turn.w)), 2);
  const radial = local(touch.ray);
  const normal = local(touch.normal);
  const point = add({ x: 0, y: touch.station - BAT.balance, z: 0 }, radial, touch.radius);
  // A face within one azimuth sector and one axial segment. The two
  // sides are identical so use the nearer pole to avoid a half turn.
  const side = Math.min(touch.radius * HALF_SECTOR, Math.sqrt(edges[touch.edge]!.square) / 2);
  const pose = {
    position: add(point, normal, -side),
    turn: upright(normal.y < 0 ? scale(normal, -1) : normal),
  };
  bat.parts = [
    {
      shape: { kind: "box", half: { x: side, y: side, z: side } },
      surface: bat.parts[0]!.surface,
      pose,
    },
  ];
  return bat;
}
