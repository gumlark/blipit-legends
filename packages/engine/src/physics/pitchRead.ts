import type { Weather } from "../contract";
import type { Vector } from "./batPhysics";
import { add, RADIUS } from "./impact";
import { acceleration, airAt } from "./pitchFlight3d";

// A first read at 150 ms, then up to one more 75 ms interval for aim.
// Leave the final 150 ms for movement. See docs/pitch.md for the evidence
// and the limits of using one timing model across hitters.
const FIRST = 0.15;
const ADJUST = FIRST / 2;
const COMMIT = 0.15;

/** Constant-acceleration projection from three visible positions. No access
 * to release spin, intended target, final location or physical arrival. */
export const projectPitch = (
  a: Vector,
  b: Vector,
  c: Vector,
  interval: number,
  elapsed: number,
  heightCm = 183,
) => {
  const speed = (axis: keyof Vector) => (3 * c[axis] - 4 * b[axis] + a[axis]) / (2 * interval);
  const curve = (axis: keyof Vector) => (c[axis] - 2 * b[axis] + a[axis]) / (interval * interval);
  const depth = -0.5 - c.z;
  const forward = speed("z");
  // Solve depth = v*t + a*t²/2 using the root that is stable near zero curvature.
  const left =
    (2 * depth) / (forward + Math.sqrt(Math.max(0, forward * forward + 2 * curve("z") * depth)));
  const at = (axis: "x" | "y") => c[axis] + left * (speed(axis) + (curve(axis) * left) / 2);
  const height = heightCm / 100;
  return {
    arrives: elapsed + left,
    spot: {
      x: at("x") / (8.5 * 0.0254 + RADIUS),
      y: (at("y") - height * 0.4025) / (height * 0.1325 + RADIUS),
    },
  };
};

interface Release {
  release: Vector;
  releaseVelocity: Vector;
  spin: Vector;
}

/** Observe only the portion of the actual trajectory available before commitment. */
export const earlyPitch = (
  { release, releaseVelocity, spin }: Release,
  heightCm?: number,
  weather?: Weather,
) => {
  const [windX, windZ] = weather?.wind ?? [0, 0];
  const air = { spin, windX, windZ, densityFactor: airAt(weather?.celsius ?? 22.2) };
  let point = release;
  let velocity = releaseVelocity;
  const watch = (seconds: number) => {
    const dt = seconds / 3;
    for (let i = 0; i < 3; i++) {
      const mid = add(velocity, acceleration(velocity, point.y, air), dt / 2);
      const half = point.y + (velocity.y * dt) / 2;
      point = add(point, mid, dt);
      velocity = add(velocity, acceleration(mid, half, air), dt);
    }
    return point;
  };
  const first = watch(FIRST / 2);
  const second = watch(FIRST / 2);
  const read = projectPitch(release, first, second, FIRST / 2, FIRST, heightCm);
  const extra = Math.min(ADJUST, read.arrives - FIRST - COMMIT);
  if (extra <= 0) return { seen: read.spot, tracked: read.spot, arrives: read.arrives };
  const third = watch(extra / 2);
  const fourth = watch(extra / 2);
  const adjust = projectPitch(second, third, fourth, extra / 2, FIRST + extra, heightCm);
  return { seen: read.spot, tracked: adjust.spot, arrives: read.arrives };
};
