/**
 * Plays skipped league games in a worker, so that the page stays smooth meanwhile. It knows
 * nothing about the database: the page claims, stores and counts each game.
 *
 * Don't call this file `….worker`: those files are left out of the offline download.
 */
import { runEngineGameSim } from "@feat/gameplay/engineAdapter/headless";

import type { PlayedGame, PlayGame } from "./skippedGames.messages";

const answer = (message: PlayedGame) => postMessage(message);

addEventListener("message", ({ data }: MessageEvent<PlayGame>) => {
  runEngineGameSim(data).then(
    (game) => answer({ game }),
    (error: unknown) => answer({ failed: String(error) }),
  );
});
