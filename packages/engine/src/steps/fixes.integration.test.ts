import { describe, expect, it } from "vitest";

import { takeTurn } from "../../takeTurn";
import type { Answer, Game, GameEvent, Order, Setup } from "../contract";
import { keepUp, startRunning, workloads } from "../save";
import { playGame, problemsIn, testSetup } from "../testing";
import { advance, createGame } from "./index";
import { NO_STEAL } from "./seats";

/* One test for each bug that the reviews of the first version found. */

const seats: Order[] = [
  { do: "takeSeat", seat: { side: 0, role: "manager" } },
  { do: "takeSeat", seat: { side: 1, role: "manager" } },
];
const lazily = <T>(make: () => T) => {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
};
const find = (
  want: (game: Game) => boolean,
  options: { orders?: Order[]; spread?: number; setup?: (seed: number) => Setup } = {},
): Game => {
  const { orders = [], spread = 0, setup = (seed) => testSetup(seed, { spread }) } = options;
  for (let seed = 1; seed < 200; seed++) {
    let game = createGame(setup(seed));
    let give = orders;
    while (game.phase.at !== "final") {
      if (want(game)) return game;
      const answer: Answer | undefined = game.open
        ? { question: game.open.id, by: "skip" }
        : undefined;
      game = advance(game, { orders: give, answer, until: "phase" }).game;
      give = [];
    }
  }
  throw new Error("Never came up");
};
const yes = (game: Game, value: unknown): Answer => ({
  question: game.open!.id,
  by: "person",
  value: value as never,
});
const types = (events: readonly GameEvent[]) => events.map((e) => e.type);
/** The same teams, with the pitchers batting ninth. */
const noDh = (seed: number): Setup => {
  const setup = testSetup(seed);
  const teams = setup.teams.map((team) => ({
    ...team,
    lineup: team.lineup.map((e) =>
      e.spot === "DH" ? ({ id: team.startingPitcher, spot: "P" } as const) : e,
    ),
  }));
  return { ...setup, teams: [teams[0]!, teams[1]!] };
};

/** The same teams, whose pitchers are the designated hitters too. */
const pitcherAsDh = (seed: number): Setup => {
  const setup = testSetup(seed);
  const teams = setup.teams.map((team) => ({
    ...team,
    lineup: team.lineup.map((e) => (e.spot === "DH" ? { ...e, id: team.startingPitcher } : e)),
  }));
  return { ...setup, teams: [teams[0]!, teams[1]!] };
};

/** Fifteen whole games, played once. Only what the tests below ask about is kept. */
const fifteen = lazily(() =>
  Array.from({ length: 15 }, (_, i) => {
    const events: GameEvent[] = [];
    const { book } = playGame(testSetup(i + 1, { spread: 20 }), {
      observe: (all) =>
        events.push(
          ...all.filter(
            (e) =>
              (e.type === "playOver" && e.away) || (e.type === "chose" && e.what === "advance"),
          ),
        ),
    });
    return {
      events,
      decisions: book.decisions,
      listed: book.plays.filter((p) => p.away).map((p) => p.n),
    };
  }),
);

describe("a steal that wasn't worth asking about", () => {
  const settle = (side: 0 | 1, stealAt: number): Order => ({
    do: "settings",
    side,
    value: { stealAt, pinchHitter: false, bunt: false },
  });

  it("is looked at again when a wild pitch moves the runner up", () => {
    const wanted: Order[] = [...seats, settle(0, 1), settle(1, 1)];
    // The runner on first takes second while the batter's turn goes on.
    const game = find(
      ({ phase, now }) =>
        phase.at === "dead" &&
        phase.ruling.batter === null &&
        now.asked.includes(NO_STEAL) &&
        now.outs + phase.ruling.outs.length < 2 &&
        now.bases[0] !== null &&
        phase.ruling.bases[1]?.id === now.bases[0].id &&
        phase.ruling.bases[2] === null,
      { orders: wanted },
    );
    const ruled = advance(game, { until: "phase" }).game;
    expect(ruled.now.asked).not.toContain(NO_STEAL);
  });
});

describe("a hitter's turns at bat", () => {
  it("count when the computer weighs a pinch hitter", () => {
    const sends = (game: Game) =>
      advance(game, { until: "phase" }).events.some((e) => e.type === "changed" && e.as === "bat");
    const worn = (game: Game): Game => {
      const { batting, teams } = game.now;
      const { batting: order, up, turns } = teams[batting];
      const later = { ...teams[batting], turns: { ...turns, [order[up]!]: 12 } };
      const both = batting === 0 ? ([later, teams[1]] as const) : ([teams[0], later] as const);
      return { ...game, now: { ...game.now, teams: [...both] } };
    };
    // Somebody the computer leaves in, and would take out for being worn out and nothing else.
    const late = (g: Game): Game => ({ ...g, now: { ...g.now, inning: 8 } });
    const wanted = (g: Game) => !sends(late(g)) && sends(worn(late(g)));
    expect(wanted(find((g) => g.phase.at === "between" && wanted(g)))).toBe(true);
  });
});

describe("the mound", () => {
  it("adds up with pitchers who bat, and even with nobody left in the bullpen", async () => {
    for (let seed = 1; seed <= 6; seed++) {
      await takeTurn();
      const setup = noDh(seed);
      const bare = setup.teams.map((team) => ({ ...team, bullpen: [] }));
      const alone: Setup = { ...setup, teams: [bare[0]!, bare[1]!] };
      // In half of them the pitcher is the designated hitter as well.
      for (const one of [seed <= 3 ? pitcherAsDh(seed) : setup, alone]) {
        const { game, book } = playGame(one);
        expect(problemsIn(game, book)).toEqual([]);
        for (const list of workloads(book)) expect(list.pitches).toBeGreaterThan(0);
        if (seed > 3) continue;
        // He goes on as the hitter when he is relieved, so no reliever ever bats.
        for (const side of [0, 1] as const)
          for (const id of one.teams[side].bullpen)
            expect(book.teams[side].batters[id]).toBeUndefined();
      }
    }
  });

  it("keeps the named starter when a change is ordered before the first pitch", () => {
    const setup = testSetup(1);
    const on = setup.teams[1].bullpen[0]!;
    const { book } = playGame(setup, { first: [{ do: "changePitcher", side: 1, in: on }] });
    expect(workloads(book).find((w) => w.side === 1 && w.started)?.pitcher).toBe(
      setup.teams[1].startingPitcher,
    );
  });

  it("charges the runner of an extra inning to whoever throws its first pitch", () => {
    // Games of one inning, so the second is the first extra one.
    const short = (seed: number): Setup => {
      const setup = testSetup(seed);
      return { ...setup, rules: { ...setup.rules, innings: 1 } };
    };
    const game = find(
      (g) => g.now.inning === 2 && g.phase.at === "between" && g.now.asked.includes("half:fresh"),
      { orders: seats, setup: short },
    );
    const side = game.now.batting === 0 ? 1 : 0;
    const on = game.now.teams[side].bullpen[0]!;
    const { game: next } = advance(game, {
      orders: [{ do: "changePitcher", side, in: on }],
      until: "phase",
    });
    expect(next.now.bases[1]?.pitcher).toBe(on);
    // The same with nobody left to relieve, when somebody from the bench has to pitch.
    const alone = structuredClone(game);
    const team = alone.now.teams[side];
    team.bullpen = [];
    const order: Order = { do: "substitute", side, out: team.fielders.P, in: team.bench[0]! };
    const { now } = advance(alone, { orders: [order], until: "phase" }).game;
    expect(now.bases[1]?.pitcher).toBe(team.bench[0]);
  });

  it("goes with the run when a pitcher on base is replaced", () => {
    const game = find(
      (g) => {
        const { P } = g.now.teams[g.now.batting].fielders;
        return (
          g.now.inning > 1 &&
          g.phase.at === "between" &&
          !g.open &&
          g.now.bases.some((r) => r?.id === P)
        );
      },
      { setup: noDh, orders: seats },
    );
    const side = game.now.batting;
    const on = game.now.teams[side].bullpen[0]!;
    const out = game.now.teams[side].fielders.P;
    const { game: next } = advance(game, {
      orders: [{ do: "changePitcher", side, in: on }],
      until: "phase",
    });
    const ids = next.now.bases.map((r) => r?.id);
    expect(ids).toContain(on);
    expect(ids).not.toContain(out);
  });
});

describe("orders", () => {
  it("that wait when the game ends are refused, not lost", () => {
    let game = createGame(testSetup(1));
    let before = game;
    while (game.phase.at !== "final") {
      before = game;
      game = advance(game, { until: "phase" }).game;
    }
    expect(before.phase.at).toBe("dead");
    const order: Order = { do: "strategy", side: 0, value: "power" };
    const { events } = advance(before, { orders: [order], until: "final" });
    expect(events).toContainEqual(expect.objectContaining({ type: "refused", order }));
  });
});

describe("a runner with both bags beside them taken", () => {
  it("is tagged out instead of everyone waiting for the time limit", () => {
    const { events } = advance(createGame(testSetup(560)), { until: "final" });
    expect(types(events)).not.toContain("stopped");
  });
});

describe("what is filed away", () => {
  it("is one record a half inning, the last one with the end of the game", () => {
    let running = startRunning(createGame(testSetup(1)));
    const halves = [];
    while (running.game.phase.at !== "final") {
      const step = advance(running.game, { until: "half" });
      running = keepUp(running, step);
      halves.push(...running.closed);
      const again = keepUp(running, step);
      expect([again.closed, again.current]).toEqual([[], running.current]);
    }
    const keys = halves.map((h) => `${h.inning}:${h.batting}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(types(halves[halves.length - 1]!.events).slice(-2)).toEqual(["halfEnd", "gameEnd"]);
    expect(running.current).toEqual([]);
  });

  it("logs who made each change, and a pinch hitter from the prompt once", () => {
    let hitters = 0;
    for (const { decisions } of fifteen()) {
      hitters += decisions.filter((d) => d.kind === "pinchHitter").length;
      expect(decisions.some((d) => d.kind === "change" && d.as === "bat")).toBe(false);
      expect(decisions.every((d) => d.by === "computer")).toBe(true);
      expect(decisions.some((d) => d.kind === "strategy")).toBe(true);
    }
    expect(hitters).toBeGreaterThan(0);
  });
});

describe("a steal or a bunt that hasn't happened yet", () => {
  /** The first such question of a game, answered. Other seeds throw other pitches from there. */
  const styled = (want: "steal" | "bunt", answer: unknown) => {
    const settings = ([0, 1] as const).map(
      (side): Order => ({
        do: "settings",
        side,
        value: {
          stealAt: 0.5,
          pinchHitter: false,
          steal: want === "steal",
          bunt: want === "bunt",
        },
      }),
    );
    const question = find((g) => g.open?.kind === want, {
      orders: [...seats, ...settings],
      spread: 20,
    });
    for (let seed = 1; seed < 400; seed++) {
      const asked: Game = { ...question, setup: { ...question.setup, seed } };
      let before = asked;
      let step = advance(asked, { answer: yes(asked, answer), until: "phase" });
      while (!step.events.some((e) => e.type === "playOver")) {
        before = step.game;
        step = advance(before, { until: "phase" });
      }
      const over = step.events.find((e) => e.type === "playOver");
      const fouled =
        before.phase.at === "dead" &&
        before.phase.pitch?.call === "foul" &&
        over?.type === "playOver" &&
        over.ruling.batter === null &&
        step.game.now.strikes < 2;
      if (fouled) return step.game;
    }
    throw new Error("Never came up");
  };

  it("stays on after a foul", () => {
    expect(styled("bunt", "bunt").now.order).toBe("bunt");
    const running = styled("steal", "go");
    expect(running.now.bases.some((r) => r?.id === running.now.going)).toBe(true);
    expect(running.now.going).not.toBeNull();
  });

  it("is asked again when the other side brings in a new pitcher", () => {
    const game = styled("steal", "go");
    const side = game.now.batting === 0 ? 1 : 0;
    game.now.teams[side].battersFaced = 3;
    const on = game.now.teams[side].bullpen[0]!;
    const next = advance(game, {
      orders: [{ do: "changePitcher", side, in: on }],
      until: "phase",
    });
    expect(next.game.now.going).toBeNull();
  });
});

describe("a runner who is going when the ball is caught", () => {
  it("goes back and stays there", () => {
    let back = 0;
    for (let seed = 1; seed <= 200 && back < 8; seed++) {
      let game = createGame(testSetup(seed, { spread: 15 }));
      let [home, tagged] = [false, false];
      while (game.phase.at !== "final") {
        if (game.phase.at === "live" && game.phase.play.caught && game.phase.play.going) {
          const { play } = game.phase;
          const runner = play.runners.find((r) => r.id === play.going)!;
          if (home) {
            back++;
            // Only a runner who tags up may go now, never one who is still stealing.
            const intent = play.intents[runner.id];
            if (intent?.do === "advance" && !tagged) expect(intent.why?.reason).toBe("tagUp");
            tagged = intent?.do === "advance";
          }
          home = !runner.mustReturn;
        } else home = tagged = false;
        game = advance(game, { until: game.phase.at === "live" ? "tick" : "phase" }).game;
      }
    }
    expect(back).toBeGreaterThan(0);
  });
});

describe("a pitch that gets away", () => {
  it("is in the play list exactly when someone moves up on it", () => {
    for (const { events, listed } of fifteen()) {
      const plays = events.flatMap((e) => (e.type === "playOver" ? [e] : []));
      expect(listed).toEqual(plays.map((p) => p.n));
      for (const p of plays)
        expect(p.ruling.runs.length > 0 || p.after.bases.some(Boolean)).toBe(true);
    }
    expect(fifteen().some(({ listed }) => listed.length > 0)).toBe(true);
  });
});

describe("pitchers who bat", () => {
  it("aren't replaced in the box when a pinch hitter is up for them", () => {
    const game = find(
      (g) => {
        const { batting, up, fielders, bench } = g.now.teams[g.now.batting];
        return (
          g.now.inning > 1 &&
          g.phase.at === "between" &&
          !g.open &&
          batting[up] === fielders.P &&
          !!bench[0]
        );
      },
      { setup: noDh, orders: seats },
    );
    const side = game.now.batting;
    const team = game.now.teams[side];
    const [hitter, arm] = [team.bench[0]!, team.bullpen[0]!];
    const orders: Order[] = [
      { do: "substitute", side, out: team.fielders.P, in: hitter },
      { do: "changePitcher", side, in: arm },
    ];
    let { game: next } = advance(game, { orders, until: "phase" });
    expect(next.now.teams[side].batting[team.up]).toBe(hitter);
    while (next.now.batting === side) {
      const answer: Answer | undefined = next.open
        ? { question: next.open.id, by: "skip" }
        : undefined;
      next = advance(next, { answer, until: "phase" }).game;
    }
    while (next.phase.at === "between" && !next.open) next = advance(next, { until: "phase" }).game;
    expect(next.now.teams[side].fielders.P).toBe(arm);
  });
});

describe("a runner who takes an extra base", () => {
  it("says so, with what they would have done otherwise", () => {
    const chose = fifteen().flatMap(({ events }) => events.filter((e) => e.type === "chose"));
    expect(chose.length).toBeGreaterThan(0);
    for (const e of chose) {
      if (e.type !== "chose") continue;
      expect(e.why.instead).toBe("hold");
      expect(e.why.chance).toBeGreaterThan(0);
      expect(e.why.chance).toBeLessThan(1);
    }
  });
});

describe("stopping at now", () => {
  it("makes several substitutions between two pitches, with no pitch in between", () => {
    const game = find(
      (g) => g.phase.at === "between" && g.now.pitchNo > 5 && g.now.bases[0] !== null,
    );
    const side = game.now.batting;
    const { batting: order, up, bench } = game.now.teams[side];
    const swap = (out: string, on: string): Order => ({ do: "substitute", side, out, in: on });
    const orders = [
      swap(order[up]!, bench[0]!),
      swap(game.now.bases[0]!.id, bench[1]!),
      swap(order[(up + 1) % 9]!, bench[2]!),
    ];
    let next = game;
    for (const one of orders) {
      const step = advance(next, { orders: [one], until: "now" });
      expect(types(step.events)).toEqual(["changed", "ordered"]);
      next = step.game;
    }
    expect(next.now.teams[side].batting).toEqual(expect.arrayContaining(bench.slice(0, 3)));
    expect(next.phase).toEqual({ at: "between" });
    expect(next.now.pitchNo).toBe(game.now.pitchNo);
    // One at a time or all together, the game is the same.
    const together = advance(game, { orders, until: "final" });
    expect(advance(next, { until: "final" }).game).toEqual(together.game);
  });

  it("anywhere in a game changes nothing", () => {
    const setup = testSetup(14, { spread: 20 });
    let game = createGame(setup);
    while (game.phase.at !== "final") {
      const still = advance(game, { until: "now" });
      expect(still).toEqual({ game, events: [] });
      game = advance(still.game, { until: "phase" }).game;
    }
    expect(game).toEqual(playGame(setup).game);
  });
});
