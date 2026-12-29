import { repositoryPath } from "@blipit/testing/paths";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { existsSync, readFileSync } from "node:fs";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";

import type { PlayedGame } from "./broadcast";

/** `before` is left out where it is what the last event left behind, as it nearly always is. */
type StoredEvent = Omit<PlayEvent, "before"> & { before?: PlayEvent["before"] };
type StoredGame = Omit<PlayedGame, "events"> & { events: StoredEvent[] };

/** The seeds in src/test/games. */
export const SAVED_SEEDS = [1, 2, 3, 4, 7, 8, 9, 10, 11, 12, 13, 42, 79, 88, 332, 777] as const;

export const savedGamePath = (seed: number): string =>
  repositoryPath(`src/test/games/${seed}.json.br`);

const sameState = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export const packGame = ({ events, ...rest }: PlayedGame): Buffer => {
  const stored: StoredGame = {
    ...rest,
    events: events.map(({ before, ...event }, i) =>
      i > 0 && sameState(events[i - 1].after, before) ? event : { ...event, before },
    ),
  };
  const text = Buffer.from(JSON.stringify(stored));
  return brotliCompressSync(text, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
      [constants.BROTLI_PARAM_LGWIN]: constants.BROTLI_MAX_WINDOW_BITS,
      [constants.BROTLI_PARAM_SIZE_HINT]: text.length,
    },
  });
};

export const unpackGame = (packed: Uint8Array): PlayedGame => {
  const { events, ...rest } = JSON.parse(brotliDecompressSync(packed).toString()) as StoredGame;
  let last: PlayEvent["before"] | undefined;
  return {
    ...rest,
    events: events.map((event) => {
      const before = event.before ?? last;
      last = event.after;
      return { ...event, before } as PlayEvent;
    }),
  };
};

/** A game as it was recorded, or null when nobody saved this seed. */
export const savedGame = (seed: number): PlayedGame | null => {
  const path = savedGamePath(seed);
  return existsSync(path) ? unpackGame(readFileSync(path)) : null;
};
