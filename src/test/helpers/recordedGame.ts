import * as pitching from "@blipit/engine/physics/pitch";
import { vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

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
    for (let i = 0; i < pitch && game.session().running.game.now.pitchNo < pitch; i++) game.pitch();
    return game.events();
  } finally {
    read.mockRestore();
  }
};
