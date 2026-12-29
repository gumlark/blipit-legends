import type { Vec3 } from "./geometry";
import { RUBBER } from "./geometry";
import { groundHeight } from "./ground";
import { openSide } from "./practiceNets";

/** Metres. A wire basket on legs, as high as a hand that hangs, so that nobody bends for a ball. */
export const BASKET = { half: 0.17, floor: 0.7, rim: 0.94, holds: 24 } as const;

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
