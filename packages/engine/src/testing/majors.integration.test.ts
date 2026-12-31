import { describe, expect, it } from "vitest";

import { takeTurn } from "../../takeTurn";
import type { GameEvent, Setup } from "../contract";
import { batSide, playerOf } from "../people";
import {
  outOfRange,
  playGame,
  problemsIn,
  type Season,
  seasonTable,
  SeasonTally,
  TEAM_KINDS,
  testSetup,
} from "./index";

/**
 * Every rate of whole games, counted from one set of games for each kind of team.
 * `ENGINE_GAMES=1500` measures closely and prints the table. Fewer games leave more to luck, which
 * the checks allow for. Real league teams are measured the same way in the app, in
 * `engineAdapter/majors.integration.test.ts`.
 */
const GAMES = Number(process.env.ENGINE_GAMES ?? 60);
const KINDS = { average: 8, ...TEAM_KINDS };
type Kind = keyof typeof KINDS;
/** The kinds that are held to the majors play them all, the others half as many. */
const gamesFor = (kind: Kind) =>
  kind === "average" || kind === "generated" ? GAMES : Math.ceil(GAMES / 2);

type PlayOver = Extract<GameEvent, { type: "playOver" }>;
const isInfield = ({ fieldedBy }: PlayOver) => fieldedBy !== null && !fieldedBy.endsWith("F");

/** Counts what `SeasonTally` doesn't. */
const countOf = (setup: Setup, events: readonly GameEvent[], add: Add) => {
  for (const e of events) {
    if (e.type === "stopped") add("stopped");
    if ((e.type === "missed" && e.how === "dive") || (e.type === "fielded" && e.effort === "dive"))
      add("dives");
    if (e.type === "fielded" && e.effort === "dive") add("dives that got the ball");
    if (e.type === "call") {
      add("pitches");
      if (e.call !== "ball" && e.call !== "calledStrike") continue;
      add("taken");
      if (!e.correct) add("wrong");
      if (e.call !== "calledStrike") continue;
      add("called");
      if (e.count.strikes === 2) add("looking");
    }
    if (e.type !== "playOver") continue;
    const { batter, outs } = e.ruling;
    if (outs.length === 3) add("triple plays");
    if (!batter || !e.launch) continue;
    if (Math.abs(e.launch.spray) < 45) {
      add("fair");
      add("angle off center", Math.abs(e.launch.spray));
      const kind = e.launch.angle < 10 ? "grounders" : "in the air";
      const side = batSide(
        playerOf(setup, e.batting, e.batter),
        playerOf(setup, e.batting === 0 ? 1 : 0, e.pitcher),
      );
      const pulled = e.launch.spray * (side === "R" ? -1 : 1);
      add(kind);
      if (pulled > 15) add(`${kind} pulled`);
      if (pulled < -15) add(`${kind} the other way`);
    }
    add(batter);
    if (batter === "single" && isInfield(e)) add("infield hits");
  }
};
type Add = (what: string, by?: number) => void;

interface Played {
  tally: SeasonTally;
  season: Season;
  count: Record<string, number>;
  /** What the books and the rules don't agree on. */
  wrong: string[];
}
const played = new Map<Kind, Promise<Played>>();
const play = async (kind: Kind): Promise<Played> => {
  const tally = new SeasonTally();
  const wrong: string[] = [];
  const count: Record<string, number> = {};
  const add: Add = (what, by = 1) => (count[what] = (count[what] ?? 0) + by);
  for (let seed = 1; seed <= gamesFor(kind); seed++) {
    await takeTurn();
    const setup = testSetup(seed, { spread: KINDS[kind] });
    const { game, book, closed } = tally.play(setup);
    wrong.push(...problemsIn(game, book).map((problem) => `${seed}: ${problem}`));
    for (const { events } of closed) countOf(setup, events, add);
    for (const { batters, pitchers, order } of book.teams) {
      for (const b of Object.values(batters)) {
        if (b.pa !== b.ab + b.bb + b.hbp + b.sf + b.sh) wrong.push(`${seed}: turns at bat`);
        if (b.sh > 0) add("bunts");
        add("sacrifice flies", b.sf);
      }
      for (const p of Object.values(pitchers)) {
        add("runs allowed", p.r);
        add("earned runs", p.er);
      }
      for (const spot of order.filter((ids) => ids.length > 1)) {
        add("replaced");
        if (!batters[spot[0]!]) wrong.push(`${seed}: a replaced hitter is missing`);
      }
    }
  }
  return { tally, season: tally.sum(), count, wrong };
};
/** The games of one kind of team, played for the first test that asks. */
const gamesOf = (kind: Kind) => {
  const games = played.get(kind) ?? play(kind);
  played.set(kind, games);
  return games;
};
const TIME = 60_000 + GAMES * 3000;

describe.each(["average", "generated", "starter", "strong"] as const)(
  "whole games between %s teams",
  (kind) => {
    it(
      "finish by the rules, with books that add up and no play cut short",
      async () => {
        const { wrong, count } = await gamesOf(kind);
        expect(wrong).toEqual([]);
        expect(count.stopped ?? 0).toBe(0);
        expect(count.replaced).toBeGreaterThan(0);
      },
      TIME,
    );

    it("have the strikeouts, walks and calls of real baseball", async () => {
      const { tally, count } = await gamesOf(kind);
      const { line, more, runs } = tally.totals();
      const games = gamesFor(kind);
      const of = (what: string) => count[what] ?? 0;
      // The ranges in the requirements, and three standard errors of luck for this many games.
      const within = (part: number, whole: number, low: number, high: number) => {
        const luck = (rate: number) => 3 * Math.sqrt((rate * (1 - rate)) / whole);
        expect(part / whole).toBeGreaterThan(low - luck(low));
        expect(part / whole).toBeLessThan(high + luck(high));
      };
      within(more.so, line.pa, 0.21, 0.235);
      within(of("looking"), more.so, 0.21, 0.27);
      within(line.bb, line.pa, 0.082, 0.095);
      within(of("called"), of("taken"), 0.3, 0.35);
      within(of("wrong"), of("taken"), 0.06, 0.08);
      expect(of("pitches") / line.pa).toBeGreaterThan(3.8 - 0.4 / Math.sqrt(games));
      expect(of("pitches") / line.pa).toBeLessThan(4 + 0.4 / Math.sqrt(games));
      within(more.hbp, line.pa, 0, 0.014);
      // Wide, because the kinds of teams differ.
      const near = (rate: number, low: number, high: number) => {
        const luck = (spread: number) => 3 * Math.sqrt(spread / games / 2);
        expect(rate).toBeGreaterThan(low - luck(low === 3.8 ? 9.5 : low));
        expect(rate).toBeLessThan(high + luck(low === 3.8 ? 9.5 : high));
      };
      near(runs.reduce((sum, run) => sum + run, 0) / games / 2, 3.8, 5.3);
      near(line.hr / games / 2, 0.7, 1.7);
    });
  },
);

describe("a season of games", () => {
  it.each(["average", "generated"] as const)(
    "between %s teams has the numbers of the majors",
    async (kind) => {
      const { season } = await gamesOf(kind);
      if (GAMES >= 1000) process.stdout.write(`${seasonTable({ [kind]: season })}\n`);
      expect(outOfRange(season, GAMES >= 1000 ? 1 : 3)).toEqual([]);
    },
  );

  it("has a sacrifice bunt now and then", async () => {
    expect((await gamesOf("average")).count.bunts).toBeGreaterThan(0);
  });
});

describe("the plays of average teams", () => {
  it.each([
    ["error", 0.2, 0.36],
    ["infield hits", 0.5, 1.05],
    ["dives", 0.8, 1.8],
    ["sacrifice flies", 0.12, 0.35],
  ] as const)("%s: %d to %d for each team in a game", async (what, low, high) => {
    const { count } = await gamesOf("average");
    const teams = GAMES * 2;
    const luck = GAMES >= 1000 ? 0 : 2.5 * Math.sqrt((low + high) / 2 / teams);
    const rate = (count[what] ?? 0) / teams;
    expect(rate).toBeGreaterThan(low - luck);
    expect(rate).toBeLessThan(high + luck);
  });

  it("get to about half the balls they dive for", async () => {
    const { count } = await gamesOf("average");
    const share = count["dives that got the ball"]! / count.dives!;
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.6);
  });

  it("let in a few runs that aren't the pitcher's", async () => {
    const { count } = await gamesOf("average");
    expect(count["earned runs"]).toBeLessThan(count["runs allowed"]!);
    expect(count["earned runs"]! / count["runs allowed"]!).toBeGreaterThan(0.8);
  });

  it("send more balls up the middle than down the lines", async () => {
    const { count } = await gamesOf("average");
    // Spread evenly from line to line they would be 22.5 degrees off center.
    const average = count["angle off center"]! / count.fair!;
    expect(average).toBeGreaterThan(16);
    expect(average).toBeLessThan(20);
  });

  it("have grounders pulled about three times as often as hit the other way", async () => {
    const { count } = await gamesOf("average");
    const share = (what: string, of: string) => count[what]! / count[of]!;
    expect(share("grounders pulled", "grounders")).toBeGreaterThan(0.43);
    expect(share("grounders pulled", "grounders")).toBeLessThan(0.55);
    expect(share("grounders the other way", "grounders")).toBeLessThan(0.22);
    expect(share("in the air pulled", "in the air")).toBeLessThan(0.4);
  });

  it("are hardly ever a triple play", async () => {
    const { count } = await gamesOf("average");
    expect(count["triple plays"] ?? 0).toBeLessThanOrEqual(2 + GAMES / 150);
  });
});

describe("a team's gloves", () => {
  /** The same average teams, but one of them fields better or worse: first one, then the other. */
  const wins = async (fielding: number, games: number): Promise<number> => {
    let won = 0;
    for (let seed = 1; seed <= games; seed++) {
      await takeTurn();
      const setup = structuredClone(testSetup(seed, { spread: 5 })) as Setup;
      for (const side of [0, 1] as const) {
        for (const team of [0, 1] as const)
          for (const { ratings } of Object.values(setup.teams[team].players))
            Object.assign(ratings, { fielding: team === side ? fielding : 0 });
        const { score } = playGame(setup).game.now;
        if (score[side] > score[side === 0 ? 1 : 0]) won++;
      }
    }
    return won / games / 2;
  };

  // A rating of 100 in the editor is 13.3 here, 60 is 0 and 0 is -20. It takes many games to see.
  it.runIf(GAMES >= 1000).each([
    [40 / 3, 0.58],
    [-20, 0.41],
  ])(
    "rated %d win about %d of their games",
    async (fielding, share) => {
      expect(Math.abs((await wins(fielding, GAMES)) - share)).toBeLessThan(0.03);
    },
    GAMES * 6000,
  );
});
