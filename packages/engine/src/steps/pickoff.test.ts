import { expect, it } from "vitest";

import { onlyCount, ruleOnPlay } from "../referee";
import { keepUp, openSaved, saveGame, startRunning } from "../save";
import { testSetup } from "../testing";
import { advance, createGame } from "./advance";
import { startPlay } from "./play";
import { batterId, dice } from "./work";

const runningAt = (seed: number, used = 0) => {
  const setup = testSetup(1);
  setup.seed = seed;
  setup.rules.pickoffs = true;
  const initial = createGame(setup);
  const running = keepUp(startRunning(initial), advance(initial, { until: "phase" }));
  const { game } = running;
  game.phase = { at: "between" };
  game.now.balls = 2;
  game.now.strikes = 1;
  game.now.bases[0] = {
    id: game.now.teams[0].batting[8]!,
    pitcher: game.now.teams[1].fielders.P,
    earned: true,
  };
  if (used) game.now.disengagements = used;
  running.book.now.left = 1;
  running.book.now.onBase = [game.now.bases[0].id];
  return running;
};

it("inherits the count on a pitching change, then resets after an advance or a completed PA", () => {
  const { game } = runningAt(1, 2);
  const defense = game.now.teams[1];
  defense.battersFaced = 3;
  const replacement = defense.bullpen[0]!;
  const changed = advance(game, {
    until: "now",
    orders: [{ do: "changePitcher", side: 1, in: replacement }],
  }).game;
  expect(changed.now.teams[1].fielders.P).toBe(replacement);
  expect(changed.now.disengagements).toBe(2);
  const count = onlyCount(changed.now, 2, 2);
  for (const ruling of [
    count,
    { ...count, bases: [null, changed.now.bases[0], null] as typeof count.bases },
    { ...count, batter: "walk" as const },
  ]) {
    const after = advance(
      { ...changed, phase: { at: "dead", pitch: null, play: null, ruling } },
      { until: "phase" },
    );
    expect(after.game.now.disengagements).toBe(ruling === count ? 2 : undefined);
  }
});

it("rejects impossible tallies and preserves unflagged legacy games", () => {
  const saved = saveGame(runningAt(1, 2));
  saved.snapshot!.now.disengagements = -1;
  expect(openSaved(saved)).toEqual({ ok: false, why: "damaged" });
  delete saved.snapshot!.now.disengagements;
  delete saved.setup.rules.pickoffs;
  const opened = openSaved(JSON.parse(JSON.stringify(saved)));
  if (!opened.ok) throw Error(opened.why);
  expect(opened.running.game.setup.rules.pickoffs).toBeUndefined();
  expect(advance(opened.running.game, { until: "phase" }).game.phase.at).toBe("set");
});

const checkMove = (seed: number, used = 0) => {
  const initial = runningAt(seed, used);
  const { game } = initial;
  const pending = advance(game, { until: "phase" });
  const running = keepUp(initial, pending);
  const saved = saveGame(running);
  const opened = openSaved(JSON.parse(JSON.stringify(saved)));
  if (!opened.ok) throw Error(opened.why);
  const { phase } = opened.running.game;
  if (phase.at !== "dead" || !phase.pickoff) throw Error("Expected a throw before delivery");
  const settled = advance(opened.running.game, { until: "phase" });
  const resumed = keepUp(opened.running, settled);
  const continuous = advance(game, { until: "pitch" });
  expect([...pending.events, ...settled.events]).toEqual(continuous.events);
  expect(continuous.game).toEqual(resumed.game);
  expect(resumed.game.now).toMatchObject({
    balls: 2,
    strikes: 1,
    pitchNo: game.now.pitchNo,
    thrown: game.now.thrown,
  });
  expect(resumed.game.now.teams[1].pitches).toBe(game.now.teams[1].pitches);
  expect(resumed.game.now.teams[1].battersFaced).toBe(game.now.teams[1].battersFaced);
  expect(resumed.book.plays.at(-1)?.pickoff?.result).toBe(phase.pickoff.result);
  expect(keepUp(resumed, settled).book).toEqual(resumed.book);
  const reopened = openSaved(JSON.parse(JSON.stringify(saveGame(resumed))));
  if (!reopened.ok) throw Error(reopened.why);
  expect(reopened.running.game.now.disengagements).toBe(resumed.game.now.disengagements);
  return { ...resumed, move: phase.pickoff };
};

it("returns safely, preserves a planned steal and uses the next move's own clock", () => {
  const { game, move } = checkMove(22);
  expect(move.result).toBe("return");
  expect(game.now.disengagements).toBe(1);
  const next = advance(game, { until: "phase" });
  expect(next.game.phase).not.toEqual(game.phase);
  const initial = runningAt(22).game;
  initial.now.going = move.runner;
  expect(advance(initial, { until: "pitch" }).game.now.going).toBe(move.runner);
});

it("scores a tag on a direct return as an assist and putout without a caught stealing", () => {
  const { game, book, move } = checkMove(490);
  expect(move.result).toBe("out");
  expect(move.tagTick!).toBeLessThan(move.returnTick);
  expect(game.now.outs).toBe(1);
  expect(game.now.bases[0]).toBeNull();
  expect(book.teams[1].fielders[move.pitcher]!.assists).toBe(1);
  expect(book.teams[1].fielders[move.receiver]!.putouts).toBe(1);
  expect(book.teams[0].batters[move.runner]?.cs ?? 0).toBe(0);
  const third = runningAt(490).game;
  third.now.outs = 2;
  const after = advance(third, { until: "pitch" }).game;
  expect(after.now.batting).toBe(1);
  expect(after.now.teams[0].up).toBe(third.now.teams[0].up);
  expect(after.now.disengagements).toBeUndefined();
  const nextArm = after.now.teams[1].bullpen[0]!;
  const changed = advance(after, {
    until: "now",
    orders: [{ do: "changePitcher", side: 1, in: nextArm }],
  });
  expect(changed.game.now.teams[1].fielders.P).toBe(nextArm);
});

it("distinguishes the short drop from a throw that gets away", () => {
  const drop = checkMove(1577);
  expect(drop.move).toMatchObject({ result: "return", miss: "drop" });
  expect(drop.book.teams[1].errors).toBe(0);
  const wild = checkMove(153);
  expect(wild.move).toMatchObject({ result: "advance", miss: "throw" });
  expect(wild.move.advanceTick!).toBeGreaterThan(wild.move.returnTick);
  expect(wild.game.now.bases[1]?.id).toBe(wild.move.runner);
  expect(wild.game.now.disengagements).toBeUndefined();
  expect(wild.book.teams[1].fielders[wild.move.pitcher]!.errors).toBe(1);
});

it("awards one base after a failed third throw", () => {
  const { game, move, book } = checkMove(2177, 2);
  expect(move).toMatchObject({ attempt: 3, result: "excessDisengagement" });
  expect(game.now.bases[1]?.id).toBe(move.runner);
  expect(game.now.disengagements).toBeUndefined();
  expect(book.teams[1].errors).toBe(0);
});

it("replays the same natural attempt when stepping or skipping the half", () => {
  const setup = testSetup(1);
  setup.rules.pickoffs = true;
  const initial = createGame(setup);
  const all = advance(initial, { until: "half" });
  expect(all.events).toContainEqual(expect.objectContaining({ type: "pickoff", pitchNo: 25 }));
  let game = initial;
  const events = [];
  for (let i = 0; (i < 100 && game.now.batting === 0) || i === 0; i++) {
    const next = advance(game, { until: "pitch" });
    events.push(...next.events);
    game = next.game;
  }
  expect(events).toEqual(all.events);
  expect(game).toEqual(all.game);
});

it("settles three straight moves in one count across saves with distinct event numbers", () => {
  let running = runningAt(818);
  running.game.now.teams[0].strategy = "aggressive";
  const pitch = running.game.now.pitchNo;
  const ids = new Set<number>();
  for (const attempt of [1, 2, 3]) {
    const next = advance(running.game, { until: "pitch" });
    const move = next.events.find((event) => event.type === "pickoff");
    if (!move) throw Error("Expected a pickoff");
    ids.add(move.n);
    expect(move.pitchNo).toBe(pitch);
    expect(move.pickoff).toMatchObject({
      attempt,
      result: attempt < 3 ? "return" : "excessDisengagement",
    });
    expect(next.events.some((event) => event.type === "pitch" || event.type === "asked")).toBe(
      false,
    );
    const opened = openSaved(JSON.parse(JSON.stringify(saveGame(keepUp(running, next)))));
    if (!opened.ok) throw Error(opened.why);
    running = opened.running;
    expect(running.game.now.disengagements).toBe(attempt < 3 ? attempt : undefined);
    expect(running.game.now).toMatchObject({ balls: 2, strikes: 1, pitchNo: pitch });
  }
  expect(ids.size).toBe(3);
  expect(running.game.now.bases[1]?.id).toBe(running.game.now.teams[0].batting[8]);
});

it("allows a third throw that retires the runner", () => {
  const { game } = runningAt(99, 2);
  game.now.teams[0].strategy = "aggressive";
  const next = advance(game, { until: "pitch" });
  expect(next.events.find((event) => event.type === "pickoff")?.pickoff).toMatchObject({
    attempt: 3,
    result: "out",
  });
  expect(next.game.now.outs).toBe(1);
  expect(next.game.now.bases).toEqual([null, null, null]);
});

it.each([true, false])(
  "keeps eligibility (%s) when a later homer would have scored the runner anyway",
  (earned) => {
    const { game } = runningAt(153);
    const on = game.now.bases[0]!;
    on.earned = earned;
    const after = advance(game, { until: "pitch" }).game;
    expect(after.now.bases[1]).toEqual(on);
    const batter = batterId(after);
    const homer = startPlay(after, dice(after), {
      start: "contact",
      launch: null,
      flight: 0,
      going: null,
      batterRuns: true,
      bunt: false,
      away: null,
      outs: [],
    });
    homer.over = "fence";
    for (const runner of homer.runners) runner.done = "scored";
    homer.scored = [
      { id: on.id, tick: 300 },
      { id: batter, tick: 500 },
    ];
    const ruling = ruleOnPlay(homer, after.now, after.setup.rules, batter, null, null, on.pitcher);
    expect(ruling.batter).toBe("homeRun");
    expect(ruling.runs).toEqual([
      { ...on, battedIn: true },
      { id: batter, pitcher: on.pitcher, earned: true, battedIn: true },
    ]);
  },
);

it.each([
  { seed: 15642, used: 0, result: "advance", earned: false, errors: 1 },
  { seed: 1257, used: 2, result: "excessDisengagement", earned: true, errors: 0 },
])("charges a run from third correctly on $result", ({ seed, used, result, earned, errors }) => {
  const running = runningAt(seed, used);
  const { game } = running;
  const on = game.now.bases[0]!;
  game.now.bases = [null, null, on];
  const next = advance(game, { until: "pitch" });
  const play = next.events.find((event) => event.type === "playOver");
  expect(play?.pickoff?.result).toBe(result);
  expect(play?.ruling.runs).toEqual([{ ...on, earned, battedIn: false }]);
  const team = keepUp(running, next).book.teams[1];
  expect(team.errors).toBe(errors);
  expect(team.pitchers[on.pitcher]).toMatchObject({ r: 1, er: Number(earned) });
});
