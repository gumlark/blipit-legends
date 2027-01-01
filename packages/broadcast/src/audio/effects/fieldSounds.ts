import type { SoundId } from "@blipit/scene3d/timeline/types";

import { createNoise } from "../variety";
import { bunt, crack, drop, foul, swish, weak } from "./batSounds";
import { type Blow, SQUARE } from "./blow";
import { cageNet, padding, screenNet } from "./cordNets";
import { pole, poleBright, poleScreen } from "./foulPole";
import { body, caught, chest, helmet, mask, pop, shin } from "./gearSounds";
import type { Knock } from "./knocks";
import { dirt, grass, seats, wall } from "./landingSounds";
import { air, effort } from "./pitchSounds";
import type { Recipe } from "./recipe";
import { bristles, slide, steps } from "./runSounds";

/** Every sound but the knocks of balls, which are recorded. */
export type MadeSound = Exclude<SoundId, Knock>;

const RECIPES: Record<MadeSound, Recipe> = {
  bat_solid: crack,
  bat_weak: weak,
  bat_foul: foul,
  bat_bunt: bunt,
  bat_miss: swish,
  bat_drop: drop,
  glove_pop: pop,
  glove_catch: caught,
  mask,
  helmet,
  body,
  chest,
  shin,
  screen: screenNet,
  net: cageNet,
  backstop: padding,
  pole,
  pole_bright: poleBright,
  pole_screen: poleScreen,
  grass,
  dirt,
  wall,
  seats,
  slide,
  plate_brush: bristles,
  run_steps: steps,
  pitch_effort: effort,
  pitch_hiss: air,
};
/** Any bat that was measured is one and the same bat, and so is the glove: only the blow is another. */
export const MEASURED: Partial<Record<MadeSound, MadeSound>> = {
  bat_weak: "bat_solid",
  bat_foul: "bat_solid",
  glove_catch: "glove_pop",
};

export const TAKES = 4;
export const SOUND_IDS = Object.keys(RECIPES) as MadeSound[];

/** One take of a field sound as raw samples. Same arguments, same sound. */
export const renderFieldSound = (
  sound: MadeSound,
  take: number,
  rate: number,
  blow?: Blow | null,
): Float32Array => {
  const recipe = RECIPES[(blow && MEASURED[sound]) ?? sound];
  return recipe(rate, createNoise(`${sound}|${take}`), blow ?? SQUARE);
};
