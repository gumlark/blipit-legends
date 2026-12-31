import type { Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import type { Stage } from "./stage";
import { stageAfter } from "./stage";

type Wanted = (event: PlayEvent, index: number, events: readonly PlayEvent[]) => boolean;

/**
 * Films only the plays a test is about, each picked up where the play before it left everybody. To
 * play a game takes no time, but to film all of it takes half a minute, most of that for pitches
 * on which nothing happens.
 */
export const filmPlays = (
  events: readonly PlayEvent[],
  wanted: Wanted,
  pacing: Exclude<Pacing, "instant"> = "realistic",
): PlayScript[] => {
  const scripts: PlayScript[] = [];
  let last: PlayScript | null = null;
  const film = (event: PlayEvent, stage: Stage | null) => buildPlayScript(event, { stage, pacing });
  events.forEach((event, i) => {
    if (!wanted(event, i, events)) {
      last = null;
      return;
    }
    const before = last ?? (i > 0 ? film(events[i - 1], null) : null);
    last = film(event, before && stageAfter(before));
    scripts.push(last);
  });
  return scripts;
};

/** The same for the game of a seed. */
export const filmPlaysOf = (
  seed: number,
  wanted: Wanted,
  pacing?: Exclude<Pacing, "instant">,
): PlayScript[] => filmPlays(playGame(seed).events, wanted, pacing);
