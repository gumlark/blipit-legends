import { beforeAll, describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import type { SpokenBeat } from "../../testing/transcript";
import { makeNamedMatchup, narrate } from "../../testing/transcript";
import { createHistory } from "./history";
import { BANTER } from "./index";

const BY_ID = new Map(BANTER.map((e) => [e.id, e]));
const BY_OPENING = new Map(BANTER.map((e) => [e.lines[0].text, e.id]));

/** Exchanges heard in a game, in order. Openings with a player's name in them are left out. */
const conversations = (beats: SpokenBeat[]): string[] =>
  beats.flatMap((b) => b.lines.flatMap((l) => BY_OPENING.get(l.text) ?? []));

describe("five games in a row", () => {
  let games: string[][];
  beforeAll(() => {
    const history = createHistory();
    games = [1, 2, 3, 5, 6].map((seed) => {
      const initial = makeNamedMatchup(seed);
      return conversations(narrate(playGame(seed, initial).events, initial, { history }));
    });
  });

  it("keeps them talking all game", () => {
    for (const game of games) expect(game.length).toBeGreaterThan(25);
  });

  it("never repeats a conversation within a game", () => {
    for (const game of games) expect(new Set(game).size).toBe(game.length);
  });

  it("feels like a new set each time", () => {
    // Callbacks may only be told after their opening, so a few return along with it.
    const repeated = games.slice(1).map((game, i) => {
      const before = new Set(games.slice(0, i + 1).flat());
      return game.filter((id) => before.has(id)).length / game.length;
    });
    expect(repeated.reduce((sum, share) => sum + share, 0) / repeated.length).toBeLessThan(0.2);
    expect(Math.max(...repeated)).toBeLessThan(0.3);
  });

  it("only picks up a thread that was started, and keeps clashing ones apart", () => {
    for (const game of games) {
      game.forEach((id, i) => {
        const { after, not } = BY_ID.get(id)!;
        if (
          after &&
          !/\{/.test(
            BY_ID.get(after)!
              .lines.map((l) => l.text)
              .join(),
          )
        )
          expect(game.slice(0, i), id).toContain(after);
        for (const other of not) expect(game, id).not.toContain(other);
      });
    }
  });
});
