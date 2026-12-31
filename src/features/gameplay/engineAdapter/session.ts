import type { BatPhysics } from "@blipit/engine";
import type { GameEngine } from "@feat/gameplay/context/engine";
import type { State } from "@feat/gameplay/context/gameStateTypes";
import { appLog } from "@shared/utils/logger";

import { PlayAhead } from "./ahead";
import { buntSign } from "./buntSign";
import { carryOverGame } from "./carryOverSaves";
import { fieldPlan } from "./fieldPlan";
import { beginKeeping, openStored } from "./keeper";
import { loadGamePhysics, prepareBodies } from "./physics";
import type { Session } from "./sessionType";
import { act, start } from "./simulation";

const engineFor = (physics?: BatPhysics): GameEngine => ({
  ...(physics && { requiresPhysics: true }),
  start,
  act: (game, action) => act(game as Session, action, physics),
  // Settled saves contain just the public view and no running session.
  fieldPlan: (game) => fieldPlan((game as Session).running?.game.setup.weather?.park),
  begin: beginKeeping,
  open: openStored,
  buntSign,
  carryOver: carryOverGame,
});
/**
 * CPU and live games require the same loaded port before the first play.
 *
 * @param initial A game that is watched. It gets a worker that plays ahead, until it is closed.
 */
export const loadGameEngine = async (initial?: {
  rosters?: State["playerOverrides"];
  active: () => boolean;
}): Promise<GameEngine> => {
  const physics = await loadGamePhysics();
  // The scoreboard and the first save need the engine, not 40 cold solves.
  // A play can request a fit immediately. Both paths use the same synchronous
  // cache, so a miss never changes the body or the outcome of a play.
  if (initial?.rosters) {
    void prepareBodies(physics, initial.rosters, initial.active).catch((error: unknown) => {
      appLog.warn("Could not prepare player movement in advance", error);
    });
  }
  const engine = engineFor(physics);
  if (!initial) return engine;
  const beside = new PlayAhead((game, action) => act(game, action, physics));
  return {
    ...engine,
    act: (game, action) => beside.act(game as Session, action),
    close: () => beside.close(),
  };
};

/** Dependency-free reference used by comparison fixtures. */
export const gameEngine = engineFor();
