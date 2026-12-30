import type { GroundPoint, Vec3 } from "./geometry";
import { RUBBER } from "./geometry";
import { groundHeight } from "./ground";
import { openSide } from "./practiceNets";

/** Metres. A wire basket on legs, low enough to be seen under the rail of the screen, and high enough for a hand. */
export const BASKET = { half: 0.19, floor: 0.46, rim: 0.72, holds: 24 } as const;

/** A ball in it or beside it, with its turn as a quaternion. */
export interface LooseBall {
  at: Vec3;
  turn: readonly [x: number, y: number, z: number, w: number];
}

/** How many of the balls that were thrown before stay lying on the field. The oldest goes first. */
export const LEFT_LYING = 12;

/** From the rubber: on the side of the throwing arm, and out of its way. */
const BESIDE = 0.78;
const BEHIND = 0.42;

/** Metres. Outside the cage, beside its mouth, so that the net is between him and what is hit. */
const CATCHER = { x: 3.85, z: -0.9 } as const;

/** Where the catcher stands who throws the pitcher new balls, on the same side as the basket. */
export const catcherSpot = (arm: "L" | "R"): GroundPoint => [openSide(arm) * CATCHER.x, CATCHER.z];

/** His own basket, at his right hand while he looks toward the pitcher's. */
export const spareSpot = (arm: "L" | "R"): Vec3 => {
  const [x, z] = [openSide(arm) * CATCHER.x + 0.58, CATCHER.z - 0.05];
  return [x, groundHeight(x, z), z];
};

export const basketSpot = (arm: "L" | "R"): Vec3 => {
  const [x, z] = [RUBBER[0] + openSide(arm) * BESIDE, RUBBER[1] - BEHIND];
  return [x, groundHeight(x, z), z];
};
