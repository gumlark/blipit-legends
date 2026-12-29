import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";

import { playLive } from "./broadcast";
import { packGame, savedGame, savedGamePath, unpackGame } from "./savedGames";

/** RECORD_GAMES=2,42 saves those seeds as the engine plays them now. See src/test/games/README.md. */
const RECORD = (process.env.RECORD_GAMES ?? "").split(",").filter(Boolean).map(Number);

it("gives back a game as it was played, and null for one that nobody saved", () => {
  const game = playLive(RECORD[0] ?? 6);
  const again = unpackGame(packGame(game));
  // JSON leaves out undefined and the sign of a zero.
  expect(again).toEqual(JSON.parse(JSON.stringify(game)));
  expect(savedGame(-1)).toBeNull();
});

it.runIf(RECORD.length > 0).each(RECORD)("saves game %i", (seed) => {
  writeFileSync(savedGamePath(seed), packGame(playLive(seed)));
});
