import type { BallPath, BallPoint, GroundSpot, Weather } from "../contract";
import { keep } from "../math";
import { roomAt } from "./field";
import { acceleration, airAt } from "./pitchFlight3d";

const MILD = 22.2;
const calm = { densityFactor: airAt(MILD), windX: 0, windZ: 0, spin: { x: 0, y: 0, z: 0 } };

/**
 * A fielder's arm and throwTime already give a travel time through ordinary air. Integrate
 * the difference from that drag along the selected arc. Keep the intended range and height
 * profile, allow lateral drift and let the receiver react to the changed arrival time.
 */
export const adjustThrow = (
  path: BallPath,
  weather: Weather,
  dir: GroundSpot,
  pace: number,
  ticks: number,
): BallPath => {
  const [windX, windZ] = weather.wind;
  if (!windX && !windZ && weather.celsius === MILD) return path;
  const air = { windX, windZ, densityFactor: airAt(weather.celsius), spin: calm.spin };
  const [dx, dz] = dir;
  const points: BallPoint[] = [path.points[0]!];
  let arrives = path.arrives;
  let dvx = 0,
    dvz = 0,
    side = 0,
    delay = 0;
  for (let i = 1; i < path.points.length; i++) {
    const [t, x, h, z] = path.points[i]!;
    if (t <= path.lands) {
      const [before, , previous] = path.points[i - 1]!;
      const nominal = (t - before) / ticks;
      const height = (previous + h) / 2;
      const v = { x: dx * pace, y: (h - previous) / nominal, z: dz * pace };
      const reference = acceleration(v, height, calm);
      const current = acceleration({ x: v.x + dvx, y: v.y, z: v.z + dvz }, height, air);
      const ax = current.x - reference.x,
        az = current.z - reference.z;
      const midX = dvx + 0.5 * nominal * ax,
        midZ = dvz + 0.5 * nominal * az;
      const forward = pace + dx * midX + dz * midZ;
      // The fixed forward coordinate only makes sense on a throw moving downrange.
      if (!(forward > 0)) return path;
      const dt = (nominal * pace) / forward;
      side += (dx * midZ - dz * midX) * dt;
      if (path.arrives !== undefined && path.arrives > before && path.arrives <= t) {
        arrives = before + delay + ((path.arrives - before) * dt) / nominal;
      }
      delay += (dt - nominal) * ticks;
      dvx += ax * dt;
      dvz += az * dt;
    }
    const at: GroundSpot = [keep(x - dz * side, 3), keep(z + dx * side, 3)];
    if (roomAt(at, weather.park) < 0) {
      // A crosswind can carry a missed throw to the wall before the original roll ends.
      const [previous, x0, y0, z0] = points[points.length - 1]!;
      const along = (p: number): GroundSpot => [x0 + p * (at[0] - x0), z0 + p * (at[1] - z0)];
      let inside = 0,
        outside = 1;
      for (let j = 0; j < 24; j++) {
        const mid = (inside + outside) / 2;
        if (roomAt(along(mid), weather.park) >= 0) inside = mid;
        else outside = mid;
      }
      const [wallX, wallZ] = along(inside);
      const height = y0 + inside * (h - y0);
      const hit = previous + inside * (t + delay - previous);
      if (hit > previous) points.push([hit, wallX, height, wallZ]);
      // Throws stop horizontally at the boundary. Let an airborne ball fall to the ground.
      if (height > 0) points.push([hit + ticks * Math.sqrt((2 * height) / 9.81), wallX, 0, wallZ]);
      return { ...path, points, lands: Math.min(path.lands + delay, hit) };
    }
    points.push([t + delay, at[0], h, at[1]]);
  }
  if (path.arrives !== undefined && path.arrives > path.lands) arrives = path.arrives + delay;
  return {
    ...path,
    points,
    lands: path.lands + delay,
    ...(arrives === undefined ? {} : { arrives }),
  };
};
