import type { HeadlessGame, HeadlessGameOptions } from "@feat/gameplay/sim/headless";

type Play = (options: HeadlessGameOptions) => Promise<HeadlessGame | null>;

/**
 * Really plays a game when it is asked for the first time, and gives the same one to whoever asks
 * for exactly the same game again. Any difference before the first pitch, such as how rested a
 * pitcher is, makes it another game, which is played. So two ways of going through a season can be
 * compared for the price of one. That the engine plays a game the same way twice is the business
 * of sameSeason.realGames.integration.test.ts, which must not use this.
 */
export const playedOnce = (play: Play) => {
  const games = new Map<string, ReturnType<Play>>();
  return async (options: HeadlessGameOptions): Promise<HeadlessGame | null> => {
    const key = JSON.stringify(options);
    if (!games.has(key)) games.set(key, play(options));
    return structuredClone(await games.get(key)!);
  };
};
