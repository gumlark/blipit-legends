import * as pitching from "@blipit/engine/physics/pitch";
import { vi } from "vitest";

import { type EngineGameFixture, startEngineGame } from "@test/helpers/engine";

/** A throw over takes a turn without advancing the pitch number. Keep the live rules
 * and fail explicitly if the game ends before the requested delivery. */
export const playThroughPitch = (game: EngineGameFixture, pitch: number) => {
  for (let i = 0; i < 2000 && !game.view().gameOver; i++) {
    if (game.session().running.game.now.pitchNo >= pitch) break;
    game.pitch();
  }
  const reached = game.session().running.game.now.pitchNo;
  if (reached !== pitch) throw Error(`Expected pitch ${pitch}, reached ${reached}`);
  return game.events();
};

// Recreate the exact plays filmed for the movement review. A changed batting
// read can turn the requested slide into a foul ball many pitches earlier.
// Pin only that input during synchronous generation. The current engine still
// decides contact, movement and calls. Playback never sees the override.
export const recordedGame = (
  seed: number,
  pitch: number,
  engine: NonNullable<Parameters<typeof startEngineGame>[2]>,
) => {
  const game = startEngineGame(seed, {}, engine);
  const deliver = pitching.throwPitch;
  const read = vi
    .spyOn(pitching, "throwPitch")
    .mockImplementation((plan, by, dice) => deliver(plan, { ...by, tracking: 0.56 }, dice));
  try {
    return playThroughPitch(game, pitch);
  } finally {
    read.mockRestore();
  }
};
