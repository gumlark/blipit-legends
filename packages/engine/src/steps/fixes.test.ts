import { describe, expect, it } from "vitest";

import type { Answer, Game, GameEvent, Order, OutMade } from "../contract";
import { battingRatings, playerOf } from "../people";
import { battedPath, landingOf, thrownPath } from "../physics";
import { onlyCount } from "../referee";
import { keepUp, openSaved, saveGame, startRunning } from "../save";
import { testSetup, testTeam } from "../testing";
import { advance, createGame } from "./index";
import { startPlay } from "./play";
import { NO_STEAL } from "./seats";
import { dice } from "./work";
/* One test for each bug that the reviews of the first version found. */

const seats: Order[] = [
  { do: "takeSeat", seat: { side: 0, role: "manager" } },
  { do: "takeSeat", seat: { side: 1, role: "manager" } },
];
/** First inning, after the leadoff hitter reaches or is retired. */
const betweenPitches = (bag?: 0 | 1): Game => {
  const game = createGame(testSetup(1));
  const [away, home] = game.now.teams;
  game.nextEvent = 10;
  game.now.inning = 1;
  game.now.batting = 0;
  game.now.pitchNo = 4;
  away.up = 1;
  if (bag !== undefined)
    game.now.bases[bag] = { id: away.batting[0]!, earned: true, pitcher: home.fielders.P };
  else game.now.outs = 1;
  return game;
};

const flight = {
  kind: "fastball",
  arrives: 0.42,
  speed: 40,
  spot: { x: 0, y: 0 },
  seen: { x: 0, y: 0 },
} as const;
const contact = (): Game => {
  const game = betweenPitches();
  const play = startPlay(
    game,
    dice(game),
    {
      start: "contact",
      launch: { speed: 28, angle: 60, spray: 10 },
      batterRuns: true,
      bunt: false,
      away: null,
      flight: flight.arrives,
      going: null,
      outs: [],
    },
    true,
  );
  game.phase = {
    at: "live",
    play,
    decided: null,
    count: null,
    pitch: { flight, call: "inPlay", correct: true },
  };
  return game;
};
const yes = (game: Game, value: Extract<Answer, { by: "person" }>["value"]): Answer => ({
  question: game.open!.id,
  by: "person",
  value,
});
const asked = (kind: "steal" | "count30" | "shift" | "pinchHitter", orders: Order[] = seats) => {
  const start = betweenPitches(kind === "steal" ? 0 : kind === "pinchHitter" ? 1 : undefined);
  if (kind === "count30") start.now.balls = 3;
  if (kind === "pinchHitter") start.now.inning = 8;
  if (kind === "steal")
    Object.assign(start.now.teams[0].settings, { stealAt: 0.4, pinchHitter: false, bunt: false });
  const { game } = advance(start, { orders, until: "phase" });
  expect(game.open?.kind).toBe(kind);
  return game;
};
const types = (events: readonly GameEvent[]) => events.map((e) => e.type);

describe("an open prompt", () => {
  it("is asked again after the other team changes pitchers", () => {
    const game = asked("steal");
    const side = game.now.batting === 0 ? 1 : 0;
    game.now.teams[side].battersFaced = 3;
    const order: Order = {
      do: "changePitcher",
      side,
      in: game.now.teams[side].bullpen[0]!,
    };
    const next = advance(game, { orders: [order], until: "phase" });
    expect(next.events).toContainEqual(expect.objectContaining({ type: "changed", as: "pitch" }));
    expect(next.game.open?.kind).toBe("steal");
    expect(next.game.open?.id).not.toBe(game.open?.id);
  });

  it("is answered by the computer when the manager leaves", () => {
    const game = asked("count30");
    const seat = game.open!.seat;
    const next = advance(game, { orders: [{ do: "leaveSeat", seat }], until: "phase" });
    expect(next.events).toContainEqual(
      expect.objectContaining({ type: "decided", kind: "count30", by: "computer", value: "take" }),
    );
  });

  it("about a steal is asked again when the strategy changes, with the new chance", () => {
    const game = asked("steal");
    const side = game.now.batting;
    const told = (value: "aggressive" | "patient") =>
      advance(game, { orders: [{ do: "strategy", side, value }], until: "now" }).game.open;
    const chance = (open: Game["open"]) => (open!.context as { chance: number }).chance;
    expect(told("aggressive")).toMatchObject({ kind: "steal" });
    expect(chance(told("aggressive"))).toBeGreaterThan(chance(told("patient")));
    const same = advance(game, {
      orders: [{ do: "strategy", side, value: game.now.teams[side].strategy }],
      until: "now",
    }).game.open;
    expect(same!.id).toBe(game.open!.id);
  });

  it("about a steal goes to the pinch runner, with a chance of their own", () => {
    const game = asked("steal");
    const { runner } = game.open!.context as { runner: string };
    const side = game.now.batting;
    const on = game.now.teams[side].bench[0]!;
    const swap: Order = { do: "substitute", side, out: runner, in: on };
    const next = advance(game, { orders: [swap], until: "phase" });
    expect(next.events).toContainEqual(expect.objectContaining({ type: "changed", as: "run" }));
    expect(next.game.now.bases.some((r) => r?.id === on)).toBe(true);
    expect(next.game.open?.context).toMatchObject({ runner: on });
    expect(next.events.filter((e) => e.type === "asked")).toHaveLength(1);
    // Told to go and then replaced: the order was for the first runner.
    const going = advance(game, { answer: yes(game, "go"), until: "phase" }).game;
    const told: Game = { ...going, phase: { at: "between" } };
    const after = advance(told, { orders: [swap], until: "pitch" });
    expect(after.events.some((e) => e.type === "going" && e.runner === runner)).toBe(false);
  });
});

describe("a steal that wasn't worth asking about", () => {
  const settle = (side: 0 | 1, stealAt: number): Order => ({
    do: "settings",
    side,
    value: { stealAt, pinchHitter: false, bunt: false },
  });
  /** Someone on first, and a manager who only wants to hear about a sure thing. */
  const quiet = (): Game => {
    const { game } = advance(betweenPitches(0), {
      orders: [...seats, settle(0, 1), settle(1, 1)],
      until: "phase",
    });
    expect(game.now.asked).toContain(NO_STEAL);
    // Between two pitches of the same at-bat.
    return { ...game, phase: { at: "between" } };
  };

  it("is asked in the same at-bat once the manager wants to hear about it", () => {
    const game = quiet();
    expect(advance(game, { until: "phase" }).game.open).toBeNull();
    const orders = [settle(game.now.batting, 0)];
    expect(advance(game, { orders, until: "phase" }).game.open?.kind).toBe("steal");
  });

  it("is not asked again after an answer, whatever the settings", () => {
    const orders = [settle(0, 0), settle(1, 0)];
    const held = advance(quiet(), { orders, until: "phase" }).game;
    const { game } = advance(held, { answer: yes(held, "hold"), until: "phase" });
    const later: Game = { ...game, phase: { at: "between" } };
    const again = advance(later, { orders: [settle(game.now.batting, 0.1)], until: "phase" });
    expect(again.game.open).toBeNull();
  });

  it("is asked once a person takes over from a computer that found it not worth it", () => {
    const asks: Order[] = ([0, 1] as const).map((side) => ({
      do: "settings",
      side,
      value: { stealAt: 0, computerStealAt: 0, pinchHitter: false, bunt: false },
    }));
    const decided = betweenPitches(0);
    decided.now.score = [8, 0];
    const { game } = advance(decided, { orders: asks, until: "phase" });
    expect(game.now.asked).not.toContain("steal");
    expect(game.phase.at).toBe("set");
    const between: Game = { ...game, phase: { at: "between" } };
    expect(advance(between, { until: "phase" }).game.open).toBeNull();
    const { open } = advance(between, { orders: seats, until: "phase" }).game;
    expect(open?.kind).toBe("steal");
  });

  it("stays open for a pinch runner with too small a chance to be asked about", () => {
    const orders = [settle(0, 0), settle(1, 0)];
    const { game } = advance(quiet(), { orders, until: "phase" });
    const side = game.now.batting;
    const { runner } = game.open!.context as { runner: string };
    const on = game.now.teams[side].bench[0]!;
    const next = advance(game, {
      orders: [settle(side, 1), { do: "substitute", side, out: runner, in: on }],
      until: "now",
    });
    expect(next.game.open?.context).toMatchObject({ runner: on });
  });
});

describe("a hitter's turns at bat", () => {
  it("wear them out from the fourth on, later with stamina, and only so far", () => {
    const { setup } = createGame(testSetup(1));
    const [player] = Object.values(setup.teams[0].players);
    const lost = (turns: number, stamina = 0) => {
      const one = { ...player!, ratings: { ...player!.ratings, contact: 0, power: 0, stamina } };
      const { contact, power } = battingRatings(one, turns);
      return [contact, power];
    };
    expect(lost(3)).toEqual([0, 0]);
    expect(lost(4)).toEqual([-1, -1]);
    expect(lost(6)).toEqual([-4, -2]);
    expect(lost(4, 10)).toEqual([0, 0]);
    expect(lost(3, -10)).toEqual([-3, -1]);
    expect(lost(40)).toEqual([-10, -6]);
  });

  it("wear them out when the prompt says so, for every stamina in the team editor", () => {
    const { setup } = createGame(testSetup(1));
    const [player] = Object.values(setup.teams[0].players);
    const firstTired = (editor: number) => {
      const ratings = { ...player!.ratings, contact: 0, stamina: (editor - 60) / 3 };
      return [1, 2, 3, 4, 5, 6].find((n) => battingRatings({ ...player!, ratings }, n).contact < 0);
    };
    // Today's game rounds these to -20, -20, -10, -5, 0, 5, 10, 20 and 20 points from average.
    expect([0, 44, 50, 57, 60, 63, 70, 76, 100].map(firstTired)).toEqual([
      2, 2, 3, 3, 4, 5, 5, 6, 6,
    ]);
  });
});

describe("the mound", () => {
  it("is for relievers only", () => {
    const { game } = advance(createGame(testSetup(1)), { until: "phase" });
    const { fielders, bench } = game.now.teams[1];
    const between: Game = { ...game, phase: { at: "between" } };
    const swap: Order = { do: "substitute", side: 1, out: fielders.P, in: bench[0]! };
    const { events } = advance(between, { orders: [swap], until: "phase" });
    expect(events).toContainEqual(
      expect.objectContaining({ type: "refused", reason: "notAPitcher" }),
    );
  });
});

describe("orders", () => {
  it("with nonsense in them are refused", () => {
    const { game } = advance(createGame(testSetup(1)), { until: "phase" });
    const id = game.now.teams[1].fielders.CF;
    const bad = [
      { do: "strategy", side: 0, value: "wild" },
      { do: "shift", side: 0, on: "yes" },
      { do: "settings", side: 0, value: { stealAt: Number.NaN } },
      { do: "settings", side: 0, value: { luck: 1 } },
      { do: "run", side: 0, id, intent: { do: "fly" } },
      { do: "field", side: 1, id, intent: { do: "go", to: [Number.NaN, 0] } },
      { do: "field", side: 1, id, intent: { do: "cover", bag: 0 } },
      { do: "field", side: 1, id, intent: { do: "throw", to: "nobody" } },
      { do: "field", side: 1, id, intent: { do: "dance" } },
    ] as unknown as Order[];
    for (const order of bad) {
      const { events } = advance(game, { orders: [order], until: "tick" });
      expect(events[0]).toMatchObject({ type: "refused", reason: "notAnOption" });
    }
  });

  it("for one batter don't pass to the next one", () => {
    const game = betweenPitches();
    game.held = ["0:manager", "1:manager"];
    const styled: Game = { ...game, now: { ...game.now, style: "power" } };
    const team = game.now.teams[game.now.batting];
    const swap: Order = {
      do: "substitute",
      side: game.now.batting,
      out: team.batting[team.up]!,
      in: team.bench[0]!,
    };
    expect(advance(styled, { orders: [swap], until: "phase" }).game.now.style).toBeNull();
  });
});

describe("a person at bat", () => {
  it("is asked even when the manager signals a bunt, and may bunt or not", () => {
    const start = betweenPitches(0);
    start.phase = { at: "set" };
    const side = start.now.batting;
    const team = start.now.teams[side];
    const seat = { side, role: "player", id: team.batting[team.up]! } as const;
    const signed: Game = { ...start, now: { ...start.now, order: "bunt", going: null } };
    const { game } = advance(signed, { orders: [{ do: "takeSeat", seat }], until: "pitch" });
    expect(game.open).toMatchObject({ kind: "swing", context: { sign: "bunt" } });
    const bunted = advance(game, { answer: yes(game, { swing: "bunt" }), until: "phase" }).game;
    expect(bunted.phase).toMatchObject({ at: "plate", bunt: true });
    const took = advance(game, { answer: yes(game, { swing: false }), until: "phase" }).game;
    expect(took.phase).toMatchObject({ at: "plate", bunt: false });
  });
});

describe("a ruling", () => {
  it("keeps the pitch and the call, and announces a strikeout only once it stands", () => {
    const plate = betweenPitches();
    plate.now.strikes = 2;
    plate.phase = { at: "plate", flight, swing: { swing: false }, bunt: false };
    const { game } = advance(plate, { until: "phase" });
    expect(game.phase).toMatchObject({ at: "dead", play: null, ruling: { batter: "strikeout" } });
    expect(game.phase.at === "dead" && game.phase.pitch).toMatchObject({
      call: expect.any(String),
      correct: expect.any(Boolean),
    });
    expect(types(advance(game, { until: "phase" }).events)).toContain("out");
  });
});

describe("a team sheet", () => {
  const setup = testSetup(1);
  const [away, home] = setup.teams;
  const change = (team: Partial<typeof away>) => () =>
    createGame({ ...setup, teams: [{ ...away, ...team }, home] });
  const lineup = (spot: string, id: string) =>
    away.lineup.map((e) => (e.spot === spot ? { ...e, id } : e));

  it("is refused when someone is missing a rating, listed twice or in two places", () => {
    const cf = away.lineup.find((e) => e.spot === "CF")!.id;
    const player = playerOf(setup, 0, cf);
    const ratings = { ...player.ratings, speed: Number.NaN };
    expect(change({ players: { ...away.players, [cf]: { ...player, ratings } } })).toThrow(
      "ratings",
    );
    expect(change({ lineup: lineup("DH", cf) })).toThrow("bats twice");
    expect(change({ startingPitcher: cf })).toThrow("two spots");
    expect(
      change({ lineup: away.lineup.map((e) => (e.spot === "DH" ? { ...e, spot: "LF" } : e)) }),
    ).toThrow("one spot");
  });

  it("is refused with eight hitters, and so is an umpire without a rate of misses", () => {
    const short = { ...testTeam("short"), lineup: testTeam("short").lineup.slice(1) };
    expect(() => createGame({ ...setup, teams: [short, setup.teams[1]] })).toThrow("nine");
    const plate = { id: "u", name: "U", missRate: Number.NaN, zone: "average" } as const;
    const umpires = { plate, first: plate, second: plate, third: plate };
    expect(() => createGame({ ...setup, umpires })).toThrow("umpire");
  });

  it("can't share players with the other team", () => {
    expect(() => createGame({ ...setup, teams: [away, away] })).toThrow("both teams");
  });
});

describe("orders from outside", () => {
  it("that make no sense are refused, never thrown on", () => {
    const { game } = advance(createGame(testSetup(1)), { until: "phase" });
    const id = game.now.teams[1].fielders.CF;
    const bad = [
      null,
      "bunt",
      { do: "fly", side: 0 },
      { do: "settings", side: 0, value: null },
      { do: "takeSeat" },
      { do: "takeSeat", seat: { side: 0, role: "player", id: "nobody" } },
      { do: "takeSeat", seat: { side: 0, role: "player", id: "toString" } },
      { do: "strategy", side: 5, value: "power" },
      { do: "substitute", side: 2, out: id, in: id },
      { do: "changePitcher", side: 0, in: "nobody" },
      { do: "field", side: 1, id, intent: { do: "go" } },
      { do: "field", side: 1, id, intent: { do: "go", to: [0, -20], by: Number.NaN } },
      { do: "field", side: 1, id, intent: { do: "throw", to: id } },
      { do: "run", side: 0, id },
    ] as unknown as Order[];
    for (const order of bad) {
      const { events, game: next } = advance(game, { orders: [order], until: "tick" });
      expect(events[0]).toMatchObject({ type: "refused", reason: "notAnOption" });
      expect(next.held).toEqual([]);
    }
  });

  it("can't set the style of a team the computer runs", () => {
    const { game } = advance(createGame(testSetup(1)), { until: "phase" });
    const between: Game = { ...game, phase: { at: "between" } };
    const order: Order = { do: "strategy", side: 0, value: "power" };
    const { events } = advance(between, { orders: [order], until: "phase" });
    expect(events).toContainEqual({ ...events[0], type: "refused", reason: "seatNotHeld", order });
  });

  it("for a shift stand when nobody answers the shift prompt", () => {
    const on = ([0, 1] as const).map(
      (side): Order => ({ do: "settings", side, value: { shift: true } }),
    );
    const game = asked("shift", [...seats, ...on]);
    const { side } = game.open!.seat;
    const { game: next } = advance(game, {
      orders: [{ do: "shift", side, on: true }],
      answer: { question: game.open!.id, by: "timeout" },
      until: "phase",
    });
    expect(next.now.teams[side].shift).toBe(true);
  });
});

describe("a throw to where the thrower stands", () => {
  it("still has a direction, so the play can end", () => {
    const path = thrownPath([3, -4], [3, -4], 30, 0, 0);
    expect(path.points.flat().every(Number.isFinite)).toBe(true);
  });
});

describe("a broken save", () => {
  it("is refused, whichever part of a team or phase is missing", () => {
    const { game } = advance(createGame(testSetup(1)), { until: "phase" });
    const good = saveGame(startRunning(createGame(testSetup(1))));
    const { now } = good.snapshot!;
    for (const part of ["bench", "bullpen", "used", "settings", "turns", "pitches"] as const) {
      const teams = [{ ...now.teams[0], [part]: undefined }, now.teams[1]];
      expect(
        openSaved({ ...good, snapshot: { ...good.snapshot, now: { ...now, teams } } }).ok,
      ).toBe(false);
    }
    expect(game.phase.at).toBe("set");
    for (const at of ["delivery", "flight", "plate", "live", "dead", "final", "odd"])
      expect(openSaved({ ...good, snapshot: { ...good.snapshot, phase: { at } } }).ok).toBe(false);
  });
});

describe("a save in the middle of a play", () => {
  it("is refused when anything the play needs is missing", () => {
    const fresh = startRunning(contact());
    const running = { ...fresh, book: { ...fresh.book, next: fresh.game.nextEvent } };
    const text = JSON.stringify(saveGame(running));
    expect(openSaved(JSON.parse(text)).ok).toBe(true);
    const without = (list: "fielders" | "runners" | "ball", key: string) => {
      type Part = Record<string, unknown>;
      const saved = JSON.parse(text) as {
        snapshot: { phase: { play: { fielders: Part[]; runners: Part[]; ball: Part } } };
      };
      const { [list]: part } = saved.snapshot.phase.play;
      delete (Array.isArray(part) ? part[0]! : part)[key];
      return openSaved(saved).ok;
    };
    for (const key of ["x", "vx", "speed", "arm", "ran", "busyUntil"])
      expect([key, without("fielders", key)]).toEqual([key, false]);
    for (const key of ["along", "pace", "speed", "from", "touched", "starts"])
      expect([key, without("runners", key)]).toEqual([key, false]);
    expect(without("ball", "path")).toBe(false);
  });
});

describe("a foul pop in a game", () => {
  /** A game with a ball in the air over foul ground, on a 1-1 count. */
  const popped = (catches: boolean, strikes = 1, bunt = false): Game => {
    const base = contact();
    if (base.phase.at !== "live") throw new Error("Not live");
    const launch = { speed: 28, angle: 60, spray: 60 };
    const path = battedPath(launch, 0);
    const [x, z] = landingOf(path);
    const { play } = base.phase;
    const fielders = play.fielders.map((f) =>
      f.spot === "1B" && catches ? { ...f, x, z, busyUntil: 0 } : { ...f, busyUntil: 9999 },
    );
    return {
      ...base,
      now: { ...base.now, balls: 1, strikes },
      phase: {
        ...base.phase,
        count: { balls: 1, strikes: 2 },
        play: {
          ...play,
          ...{ bunt, launch, foul: true, infieldFly: false, outs: [], fielders },
          landing: [x, z],
          ball: { mode: "batted", path },
        },
      },
    };
  };

  it("is called only once it is caught or down", () => {
    for (const [catches, call] of [
      [true, "inPlay"],
      [false, "foul"],
    ] as const) {
      const { game, events } = advance(popped(catches), { until: "pitch" });
      expect(events.filter((e) => e.type === "call")).toMatchObject([{ call }]);
      const over = events.find((e) => e.type === "playOver");
      expect(over).toMatchObject({
        launch: { spray: 60 },
        landing: [expect.any(Number), expect.any(Number)],
        ruling: { batter: catches ? "out" : null },
      });
      if (!catches) expect([game.now.balls, game.now.strikes]).toEqual([1, 2]);
    }
  });

  it("is strike three on a bunt with two strikes", () => {
    const { events } = advance(popped(false, 2, true), { until: "pitch" });
    expect(events.find((e) => e.type === "playOver")).toMatchObject({
      ruling: { batter: "strikeout" },
    });
    expect(types(events).filter((t) => t === "out")).toHaveLength(1);
  });

  it("never has a fair path, not even along the ground or off the wall", () => {
    for (const angle of [-20, 0, 2, 5, 20, 40, 70])
      for (const speed of [15, 30, 45, 52])
        for (const spray of [-80, -46, 46, 80])
          expect(battedPath({ speed, angle, spray }, 0).leaves?.how).toBe("foul");
  });
});

describe("a sign given to one team", () => {
  it("is gone when the other team comes up", () => {
    const base = betweenPitches(0);
    base.now.outs = 2;
    const outs: OutMade[] = [
      { id: base.now.bases[0]!.id, how: "tag", credit: [], at: null, tick: 1 },
    ];
    const ruling = { ...onlyCount(base.now, 0, 0), outs };
    const signed: Game = {
      ...base,
      now: { ...base.now, order: "bunt" },
      phase: { at: "dead", play: null, pitch: null, ruling },
    };
    const { game } = advance(signed, { until: "phase" });
    expect(game.now.batting).not.toBe(base.now.batting);
    expect([game.now.order, game.now.going]).toEqual([null, null]);
  });
});

describe("stopping at now", () => {
  it.each([
    ["pitch", "set", { kind: "curveball", target: { x: 0.4, y: -0.9 } }],
    ["swing", "flight", { swing: true, at: 0.42, aim: { x: 0, y: 0 } }],
    ["swing", "flight", { swing: "check", at: 0.42, aim: { x: 0, y: 0 } }],
  ] as const)("keeps the %s a person chose, in a save too", (kind, phase, value) => {
    const { teams } = testSetup(1);
    const people = teams.flatMap(({ players }, side) =>
      Object.keys(players).map(
        (id): Order => ({ do: "takeSeat", seat: { side: side as 0 | 1, role: "player", id } }),
      ),
    );
    const start = betweenPitches();
    start.phase = kind === "pitch" ? { at: "set" } : { at: "flight", flight };
    const fresh = startRunning(start);
    const running = keepUp(
      { ...fresh, book: { ...fresh.book, next: start.nextEvent } },
      advance(start, { orders: people, until: "phase" }),
    );
    expect(running.game.open?.kind).toBe(kind);
    const answer = yes(running.game, value);
    const direct = keepUp(running, advance(running.game, { answer, until: "phase" }));
    const kept = keepUp(running, advance(running.game, { answer, until: "now" }));
    expect(kept.game).toMatchObject({ phase: { at: phase }, open: null, chosen: value });
    const opened = openSaved(JSON.parse(JSON.stringify(saveGame(kept))));
    if (!opened.ok) throw new Error(opened.why);
    const later = keepUp(opened.running, advance(opened.running.game, { until: "phase" }));
    expect(later.game).toEqual(direct.game);
    expect(later.book).toEqual(direct.book);
    expect(later.game.chosen).toBeNull();
  });

  it("leaves an order that needs a dead ball waiting while it is live", () => {
    const game = contact();
    const side = game.now.batting === 0 ? 1 : 0;
    const order: Order = { do: "changePitcher", side, in: game.now.teams[side].bullpen[0]! };
    const next = advance(game, { orders: [order], until: "now" });
    expect(next.events).toEqual([]);
    expect(next.game.waiting).toEqual([order]);
  });
});

describe("a pinch hitter sent up with a style", () => {
  const onlyBats: Order[] = [
    ...seats,
    ...([0, 1] as const).map(
      (side): Order => ({ do: "settings", side, value: { steal: false, intentionalWalk: false } }),
    ),
  ];
  const question = () => asked("pinchHitter", onlyBats);

  it("bats that way, in a save too, and the next batter doesn't", () => {
    const game = question();
    const side = game.now.batting;
    const send = game.now.teams[side].bench[0]!;
    const value = { send, style: "power" } as const;
    const fresh = startRunning(game);
    // The game starts mid-inning, so its book starts there too.
    const running = { ...fresh, book: { ...fresh.book, next: game.nextEvent } };
    const sent = keepUp(running, advance(game, { answer: yes(game, value), until: "now" }));
    expect(sent.current).toContainEqual(expect.objectContaining({ type: "decided", value }));
    const opened = openSaved(JSON.parse(JSON.stringify(saveGame(sent))));
    if (!opened.ok) throw new Error(opened.why);
    let { game: next } = opened.running;
    const { up, batting: order } = next.now.teams[side];
    expect(order[up]).toBe(send);
    while (next.now.teams[side].up === up) {
      expect(next.now.style).toBe("power");
      const answer: Answer | undefined = next.open
        ? { question: next.open.id, by: "skip" }
        : undefined;
      next = advance(next, { answer, until: "pitch" }).game;
    }
    expect(next.now.style).toBeNull();
  });

  it("is refused when nobody bats that way", () => {
    const game = question();
    const send = game.now.teams[game.now.batting].bench[0]!;
    const next = advance(game, {
      answer: yes(game, { send, style: "wild" } as never),
      until: "now",
    });
    expect(next.events).toMatchObject([{ type: "refused", reason: "notAnOption" }]);
    expect(next.game.open).toEqual(game.open);
  });
});
