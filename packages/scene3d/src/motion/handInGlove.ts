import type { Vec3 } from "../field/geometry";
import { add, addScaled, cross, normalize, reject, scale } from "./vec";

/** Where a hand is and which way it points: wrist, wrist to knuckles, and out of the palm. */
interface Placed {
  wrist: Vec3;
  dir: Vec3;
  palm: Vec3;
}

/**
 * How the throwing hand of a right-hander lies in his glove, with the ball in the pocket: across the
 * glove, out of its palm, and toward its fingertips. It comes in over the heel of the palm, where the
 * leather is open, and no part of it touches leather. Found by trying: see `handInGlove.integration.test.ts`.
 */
const LIES = {
  wrist: [0.068, 0.157, 0.13],
  dir: [-0.861, -0.508, 0],
  palm: [0.427, -0.725, -0.541],
} as const satisfies Record<keyof Placed, Vec3>;

/** Metres off the palm for each metre out. */
const LIFTS = 0.5;

/** The throwing hand in this glove, or `out` metres back out of it, the way it went in. */
export const handInGlove = (glove: Placed, out = 0): Placed => {
  const { dir, palm } = glove;
  const across = cross(dir, palm);
  const turned = ([x, y, z]: Vec3): Vec3 =>
    add(addScaled(scale(across, x), palm, y), scale(dir, z));
  const points = normalize(turned(LIES.dir));
  return {
    // Lifted off the leather a little on the way, or the little finger catches the heel.
    wrist: addScaled(
      addScaled(add(glove.wrist, turned(LIES.wrist)), points, -out),
      palm,
      LIFTS * out,
    ),
    dir: points,
    palm: normalize(reject(turned(LIES.palm), points)),
  };
};
