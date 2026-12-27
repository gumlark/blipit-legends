import type { PlayEvent } from "@feat/gameplay/context/playEvents";

import { startEngineGame } from "./engine";
import { takeTurn } from "./takeTurn";

/** All events from one complete game with computer managers. */
export const playEngineGame = async (seed: number): Promise<PlayEvent[]> => {
  const game = startEngineGame(seed);
  const events: PlayEvent[] = [];
  let last = 0;
  game.playOut(() => {
    const news = game.events().filter(({ seq }) => seq > last);
    events.push(...news);
    last = news.at(-1)?.seq ?? last;
  });
  await takeTurn();
  return events;
};
