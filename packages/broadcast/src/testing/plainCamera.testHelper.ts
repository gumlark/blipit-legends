import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { PerspectiveCamera, Vector3 } from "three";

type Spot = Pick<Vector3, "x" | "y" | "z">;
type Lens = Pick<PerspectiveCamera, "aspect" | "fov" | "near" | "updateProjectionMatrix">;

/** Radians between two directions. */
export const angleBetween = (a: Vec3, b: Vec3): number =>
  2 * Math.asin(Math.min(1, Math.hypot(...a.map((v, i) => v - b[i]!)) / 2));

/** The direction from one spot to another. */
export const directionTo = (from: Vec3, to: Vec3): Vec3 => {
  const way = to.map((v, i) => v - from[i]!);
  return way.map((v) => v / Math.hypot(...way)) as unknown as Vec3;
};

/** A camera without Three.js, for code that only points one: it knows where it is and looks. */
export const plainCamera = (aspect = 16 / 9) => {
  const spot = {
    x: 0,
    y: 0,
    z: 0,
    set: (x: number, y: number, z: number) => Object.assign(spot, { x, y, z }),
  } satisfies Spot & { set: unknown };
  let facing: Vec3 = [0, 0, -1];
  const lens: Lens = { aspect, fov: 30, near: 0.3, updateProjectionMatrix: () => {} };
  const stand = {
    position: spot,
    lookAt: (x: number, y: number, z: number) => {
      facing = directionTo([spot.x, spot.y, spot.z], [x, y, z]);
    },
  };
  return {
    camera: Object.assign(lens, stand) as unknown as PerspectiveCamera,
    at: (): Vec3 => [spot.x, spot.y, spot.z],
    facing: () => facing,
    /** Everything that makes one picture differ from another. */
    picture: () => [spot.x, spot.y, spot.z, ...facing, lens.fov],
  };
};
