import { type ManagerChoices, type NewGame, throwPitch } from "@feat/gameplay/context/engine";
import type { State } from "@feat/gameplay/context/gameStateTypes";
import { getDefaultDecisionValues } from "@feat/gameplay/context/managerDecisionValues";
import type { HeadlessGameOptions } from "@feat/gameplay/sim/headless";
import { MAX_PITCHES, setUpGame, withOwnRandomness } from "@feat/gameplay/sim/headless";
import { getSeed } from "@shared/utils/rng";

import { loadGameEngine } from "./session";

/** A game takes half a second or more, so the page gets a turn this often. */
const TURN_MS = 30;

/** Lets the page draw and answer taps. Unlike a timer, it isn't slowed down in a hidden tab. */
const letPageGoOn = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/**
 * Simulate a game through the last out with the same seed and default manager settings
 * as a watched game. The caller stores the result.
 * Throws when these teams can't play.
 */
export const runEngineGameSim = async ({
  setup,
}: HeadlessGameOptions): Promise<{ finalState: State }> => {
  const engine = await loadGameEngine();
  const choices: ManagerChoices = {
    managerMode: false,
    managedTeam: 0,
    strategy: "balanced",
    decisionValues: getDefaultDecisionValues(),
  };
  // Only the start draws from the generator that a game on screen may be using too.
  let game: NewGame = withOwnRandomness(setup.seed, () =>
    engine.start(setUpGame(setup), getSeed() ?? 0),
  );
  let turnStarted = performance.now();
  for (let pitch = 0; !game.view.gameOver; pitch++) {
    if (pitch >= MAX_PITCHES)
      throw new Error(`The game with seed ${setup.seed} did not end after ${pitch} pitches`);
    game = engine.act(game, throwPitch(choices)).game;
    if (performance.now() - turnStarted < TURN_MS) continue;
    await letPageGoOn();
    turnStarted = performance.now();
  }
  return { finalState: game.view };
};
