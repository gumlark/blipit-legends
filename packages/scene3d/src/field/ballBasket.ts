import type { Vec3 } from "./geometry";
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

/** From the rubber: on the side of the throwing arm, and out of its way. */
const BESIDE = 0.78;
const BEHIND = 0.42;

export const basketSpot = (arm: "L" | "R"): Vec3 => {
  const [x, z] = [RUBBER[0] + openSide(arm) * BESIDE, RUBBER[1] - BEHIND];
  return [x, groundHeight(x, z), z];
};
