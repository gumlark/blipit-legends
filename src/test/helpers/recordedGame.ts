import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { EngineGameFixture } from "@test/helpers/engine";

type Events = ReturnType<EngineGameFixture["events"]>;

const PLAYS = join(import.meta.dirname, "../plays");

/** From where the base paths meet to the middle of first or third, metres towards the field. */
const INWARD = { 1: -0.2286 * Math.SQRT2, 2: 0, 3: 0.2286 * Math.SQRT2, 4: 0 };

/** Engines before 22 slid at a base around the corner of first and third. The real one lies inside it. */
const ontoRealBases = (events: Events): Events => {
  for (const event of events) {
    const track = "recorded" in event ? event.recorded?.track : undefined;
    for (const { bag, points } of track?.slides ?? []) {
      for (const point of points) point[1] += Math.round(INWARD[bag] * 100);
    }
    for (const call of track?.calls ?? []) {
      const slid = track?.slides?.some((s) => s.runner === call.runner && s.bag === call.bag);
      if (slid && call.tagPoint) call.tagPoint[0] += INWARD[call.bag];
    }
  }
  return events;
};

/** Plays from the movement reviews, kept as the game recorded them. Playback has to go on
 * showing them, while a better engine no longer plays them the same way. See plays/README.md.
 * This also loads the physics, whose movement profile the playback uses. */
export const recordedOnCurrentBases = async (name: string): Promise<Events> => {
  await loadGameEngine();
  return JSON.parse(readFileSync(join(PLAYS, `${name}.json`), "utf8")) as Events;
};

/** Older recordings need the original corner-to-bag adjustment exactly once. */
export const recordedPlay = async (name: string): Promise<Events> =>
  ontoRealBases(await recordedOnCurrentBases(name));

/** The same, by the game's seed and the number of the pitch. */
export const recordedGame = (seed: number, pitch: number) => recordedPlay(`${seed}-${pitch}`);
