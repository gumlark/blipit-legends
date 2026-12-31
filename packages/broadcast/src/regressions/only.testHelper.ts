import type { Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";

import type { PlayScript } from "../timeline/playScript";
import { film } from "./games.testHelper";

/**
 * Only the plays of a game that a check is about, each picked up where the play before it left off.
 * A whole game takes many times as long to film.
 */
export const filmOnly = (
  events: PlayEvent[],
  wanted: (event: PlayEvent, at: number) => boolean,
  pacing: Exclude<Pacing, "instant"> = "realistic",
): PlayScript[] =>
  events.flatMap((event, at) =>
    wanted(event, at) ? film(events.slice(Math.max(0, at - 1), at + 1), pacing).slice(-1) : [],
  );
