import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { Quat } from "@blipit/scene3d/motion/types";
import type { BigNetTouch } from "@blipit/scene3d/timeline/types";

/** Down the net, onto the grass, and a little toward the field until it lies still. */
export const falls = (since: number): Vec3 => {
  const y = Math.max(0.0368, 3 - 1.5 * since ** 2);
  const rolls = Math.min(2, Math.max(0, since - 1.4));
  return [4, y, 18 - rolls * (1 - rolls / 4)];
};
/** Half a radian a second round the way it rolls, until it lies still. */
const turns = (since: number): { turn: Quat; spin: Vec3 } => {
  const half = Math.min(3.4, since) / 4;
  return {
    turn: [-Math.sin(half), 0, 0, Math.cos(half)],
    spin: since < 3.4 ? [-0.5, 0, 0] : [0, 0, 0],
  };
};
/** A ball that the big net caught, with a fall that is easy to work out. */
export const touch = (t: number): BigNetTouch => ({ t, at: [4, 3, 18.5], way: [0, 0, 1], speed: 30, until: t + 2, falls, turns }); // prettier-ignore
