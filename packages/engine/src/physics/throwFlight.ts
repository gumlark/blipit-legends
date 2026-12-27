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
      delay += (dt - nominal) * ticks;
      dvx += ax * dt;
      dvz += az * dt;
    }
    const at: GroundSpot = [keep(x - dz * side, 3), keep(z + dx * side, 3)];
    if (roomAt(at, weather.park) < 0) {
      // A crosswind can carry a missed throw to the wall before the original roll ends.
      const end = points[points.length - 1]![0];
      return { ...path, points, lands: Math.min(path.lands + delay, end) };
    }
    points.push([t + delay, at[0], h, at[1]]);
  }
  return { ...path, points, lands: path.lands + delay };
};
