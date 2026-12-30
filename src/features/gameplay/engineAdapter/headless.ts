import type { ManagerChoices, NewGame } from "@feat/gameplay/context/engine";
import {
  getDefaultDecisionValues,
  type ManagerDecisionValues,
} from "@feat/gameplay/context/managerDecisionValues";
import { throwPitch } from "@feat/gameplay/context/throwPitch";
import type { HeadlessGame, HeadlessGameOptions } from "@feat/gameplay/sim/setUpGame";
import { MAX_PITCHES, setUpGame, withOwnRandomness } from "@feat/gameplay/sim/setUpGame";
import { appLog } from "@shared/utils/logger";
import { getSeed } from "@shared/utils/rng";

import { loadGamePhysics } from "./physics";
import type { Session } from "./sessionType";
import { act, start } from "./simulation";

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

export interface SkippedGame extends Pick<HeadlessGameOptions, "setup"> {
  /** A worker can't read them where the page keeps them, so the page sends them. */
  decisionValues?: ManagerDecisionValues;
}

/**
 * Simulate a game through the last out with the same seed and default manager settings
 * as a watched game. The caller stores the result.
 * @returns Null when the engine can't play these teams.
 */
export const runEngineGameSim = async ({
  setup,
  decisionValues = getDefaultDecisionValues(),
}: SkippedGame): Promise<HeadlessGame | null> => {
  const physics = await loadGamePhysics();
  const choices: ManagerChoices = {
    managerMode: false,
    managedTeam: 0,
    strategy: "balanced",
    decisionValues,
  };
  // Only the start draws from the generator that a game on screen may be using too.
  const started = withOwnRandomness(setup.seed, () => {
    try {
      return start(setUpGame(setup), getSeed() ?? 0, false);
    } catch (error) {
      appLog.error("The engine can't play these teams:", error);
      return null;
    }
  });
  if (!started) return null;
  let game: NewGame = started;
  let turnStarted = performance.now();
  for (let pitch = 0; !game.view.gameOver; pitch++) {
    if (pitch >= MAX_PITCHES)
      throw new Error(`The game with seed ${setup.seed} did not end after ${pitch} pitches`);
    game = act(game as Session, throwPitch(choices), physics).game;
    if (performance.now() - turnStarted < TURN_MS) continue;
    await letPageGoOn();
    turnStarted = performance.now();
  }
  return { finalState: game.view, rngState: null };
};
