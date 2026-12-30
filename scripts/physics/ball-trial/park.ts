/** The engine's standard park, as shapes and surfaces for the trial. */
import { isDirt } from "../../../packages/engine/src/physics/environment";
import { fenceDistance, wallHeight } from "../../../packages/engine/src/physics/park";
import type { Place } from "./flight";
import { DIRT, GRASS, WALL } from "./things";

const PIECES = 36;

const walls: Place["walls"] = Array.from({ length: PIECES }, (_, i) => {
  const at = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180;
    const far = fenceDistance(degrees);
    return [far * Math.sin(angle), -far * Math.cos(angle)] as const;
  };
  const [ax, az] = at(-45 + (i * 90) / PIECES);
  const [bx, bz] = at(-45 + ((i + 1) * 90) / PIECES);
  const length = Math.hypot(bx - ax, bz - az);
  const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
  // The face, not the middle of the box, stands on the line.
  const out = 0.15 / Math.hypot(x, z);
  return {
    x: x + x * out,
    z: z + z * out,
    half: length / 2 + 0.05,
    height: wallHeight([x, z]),
    turn: -Math.atan2(bz - az, bx - ax),
  };
});

export const PARK: Place = {
  surfaceAt: (x, z) => (isDirt([x, z]) ? DIRT : GRASS),
  wall: WALL,
  walls,
  celsius: 22.2,
};
