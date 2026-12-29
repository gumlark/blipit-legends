import { describe, expect, it } from "vitest";

import { takeTurn } from "../../takeTurn";
import type { AskKind, ManagerStyle, Setup } from "../contract";
import { ManagingTally, playGame, problemsIn, TEAM_KINDS, testSetup } from "./index";

const AVERAGE: ManagerStyle = { hook: 0, steals: 0, bench: 0 };
const EAGER: ManagerStyle = { hook: 1, steals: 1, bench: 1 };
const managedBy = (setup: Setup, ...styles: [ManagerStyle, ManagerStyle]): Setup => ({
  ...setup,
  teams: [
    { ...setup.teams[0], manager: styles[0] },
    { ...setup.teams[1], manager: styles[1] },
  ],
});

/** A stable number for a whole box score. */
const markOf = (value: unknown): string => {
  let hash = 0x811c9dc5;
  for (const letter of JSON.stringify(value))
    hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193) >>> 0;
  return hash.toString(16);
};

// How often league teams do each thing is checked in the app, in `engineAdapter/majors.test.ts`.
describe("managers with a style", () => {
  it.each([
    ["strong", TEAM_KINDS.strong],
    ["uneven", 10],
  ] as const)(
    "don't empty the bench or run at every chance with %s teams",
    async (_, spread) => {
      const tally = new ManagingTally();
      for (let seed = 1; seed <= 40; seed++) {
        await takeTurn();
        const running = playGame(managedBy(testSetup(seed, { spread }), EAGER, AVERAGE));
        expect(problemsIn(running.game, running.book)).toEqual([]);
        tally.add(running);
      }
      const { pinchHitters, pinchRunners, stealsOfSecond } = tally.rates();
      expect(pinchHitters).toBeLessThan(2.5);
      expect(pinchRunners).toBeLessThan(1.2);
      expect(stealsOfSecond).toBeLessThan(3);
    },
    200_000,
  );

  it("manage the same when the game is reopened after every pitch", async () => {
    for (const seed of [4, 5]) {
      await takeTurn();
      const setup = managedBy(testSetup(seed, { spread: 8 }), EAGER, AVERAGE);
      const { book } = playGame(setup, { until: "pitch" });
      expect(playGame(setup, { until: "pitch", reopen: true }).book).toEqual(book);
    }
  }, 60_000);

  it("ask a person about a pinch hitter now and then, whom they'd send themselves first", async () => {
    const asked: Partial<Record<AskKind, number>> = {};
    const games = 25;
    for (let seed = 1; seed <= games; seed++) {
      await takeTurn();
      playGame(managedBy(testSetup(seed, { spread: 4 }), AVERAGE, AVERAGE), {
        first: [{ do: "takeSeat", seat: { side: 1, role: "manager" } }],
        answer: ({ id, kind }) => {
          asked[kind] = (asked[kind] ?? 0) + 1;
          return { question: id, by: "skip" };
        },
      });
    }
    expect(asked.pinchHitter! / games).toBeGreaterThan(0.5);
    expect(asked.pinchHitter! / games).toBeLessThan(4);
    expect(asked.steal! / games).toBeLessThan(9);
  }, 100_000);
});

describe("a game from before managers had a style", () => {
  // Written down on December 24, 2026, from the version before styles.
  it.each([
    [3, [2, 3], "18194f3e"],
    [14, [3, 13], "ef899370"],
    [15, [7, 1], "be862103"],
    [92, [5, 10], "615cad03"],
    [65, [1, 3], "3100d10c"],
  ])("goes as it always did, from seed %i", (seed, runs, mark) => {
    const { book } = playGame(testSetup(seed, { spread: 8 }));
    expect(book.teams.map((team) => team.runs)).toEqual(runs);
    expect(markOf(book)).toBe(mark);
  });
});
