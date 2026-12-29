import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { EngineGameFixture } from "@test/helpers/engine";

type Events = ReturnType<EngineGameFixture["events"]>;

const PLAYS = join(import.meta.dirname, "../plays");

/** Plays from the movement reviews, kept as the game recorded them. Playback has to go on
 * showing them, while a better engine no longer plays them the same way. See plays/README.md.
 * This also loads the physics, whose movement profile the playback uses. */
export const recordedPlay = async (name: string): Promise<Events> => {
  await loadGameEngine();
  return JSON.parse(readFileSync(join(PLAYS, `${name}.json`), "utf8")) as Events;
};

/** The same, by the game's seed and the number of the pitch. */
export const recordedGame = (seed: number, pitch: number) => recordedPlay(`${seed}-${pitch}`);
