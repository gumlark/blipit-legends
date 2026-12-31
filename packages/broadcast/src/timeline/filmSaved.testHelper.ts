import type { Pacing } from "@blipit/scene3d/timeline/types";

import { savedPlays } from "@test/plays/saved/savedPlays";

import { film } from "../regressions/games.testHelper";
import type { PlayScript } from "./playScript";

/**
 * Films of the plays in a file of `src/test/plays/saved`, each picked up where the plays saved
 * before it left everyone.
 */
export const filmSaved = (
  file: unknown,
  pacing: Exclude<Pacing, "instant"> = "realistic",
): PlayScript[] =>
  savedPlays(file).map(({ event, events }) => film(events, pacing)[events.indexOf(event)]);
