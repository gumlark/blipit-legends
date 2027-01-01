import type { MotionName } from "@blipit/scene3d/motion/types";
import type { RecordedStep } from "@feat/gameplay/context/playEvents";

/** Metres up from which a glove has to leave the ground, and below which it is held low. */
const LEAPS = 2.45;
/** Metres up to where somebody gets who stays on the ground. A ball that falls slower than this many
 * metres a second goes by above that, so it takes a jump. A faster one comes down into the glove. */
const GETS_UP_TO = 2.2;
const COMES_DOWN = 8;
export const LOW = 0.95;
/** Metres up to which a ball is taken in front of the chest; above it the glove goes over the head. */
const CHEST = 1.6;
const KNEE = 0.45;
/** Metres a second below which a ball as good as lies there. */
export const LIES = 1.5;

type Catch = Pick<Extract<RecordedStep, { type: "fielded" }>, "inAir" | "effort">;

interface Approach {
  /** Recorded glove pocket in metres above the ground, or the ball if there is no glove track. */
  height: number;
  scale: number;
  gloveSide: boolean;
  falls: number;
  sudden: boolean;
  /** Horizontal speed in m/s on a second chance with time to get set. */
  looseSpeed?: number;
}

/** The movement that takes a ball where it was taken. */
export const takesWith = (
  { inAir, effort }: Catch,
  { height, scale, gloveSide, falls, sudden, looseSpeed }: Approach,
): MotionName => {
  const chest = CHEST * scale;
  if (inAir && sudden && effort !== "dive" && height > KNEE && height < chest) return "field_stab";
  if (height > LEAPS || (effort === "leap" && height > 2)) return "field_leap";
  if (inAir && height > GETS_UP_TO && falls < COMES_DOWN && effort !== "running")
    return "field_leap";
  if (effort === "dive" && height < 1.6) return gloveSide ? "field_dive" : "field_backhand";
  if (inAir && height > LOW && effort === "running") return "field_catch_run";
  if (height > LOW) return height < chest ? "field_catch_chest" : "field_catch_high";
  // Once a bobble has nearly stopped, square up over it. A backhand places
  // the feet well beyond the ball, as if still chasing it across the body.
  const settled = !inAir && looseSpeed !== undefined && looseSpeed < LIES;
  return settled || gloveSide ? "field_ground" : "field_backhand";
};
