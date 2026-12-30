import {
  advance,
  createGame,
  type EventOf,
  type GameEvent,
  keepUp,
  type Pickoff,
  startRunning,
} from "@blipit/engine";
import { reopened, testSetup } from "@blipit/engine/testing";
import { expect, it } from "vitest";

import { observeMoves, sampleRange, summarize } from "../../../scripts/physics/pickoffPairs";

const placed: EventOf<"halfStart"> = {
  n: 0,
  pitchNo: 0,
  type: "halfStart",
  inning: 10,
  batting: 0,
  runnerOnSecond: "placed",
};
const change: EventOf<"changed"> = {
  n: 1,
  pitchNo: 0,
  type: "changed",
  side: 0,
  as: "run",
  out: "placed",
  in: "runner",
  by: "computer",
  stays: false,
};
const runner = { id: "runner", pitcher: "P", earned: false };
const move: Pickoff = {
  runner: "runner",
  base: 2,
  pitcher: "P",
  receiver: "SS",
  result: "return",
  attempt: 1,
  lead: 3,
  releaseTick: 25,
  catchTick: 50,
  returnTick: 53,
  tagTick: 56,
  dive: true,
  miss: null,
  tagPoint: null,
  path: { points: [], startTick: 25, lands: 53, leaves: null },
};
const over: EventOf<"playOver"> = {
  n: 3,
  pitchNo: 0,
  type: "playOver",
  batting: 0,
  batter: "bat",
  pitcher: "P",
  errors: [],
  fieldedBy: null,
  steal: null,
  away: null,
  launch: null,
  landing: null,
  track: null,
  ruling: {
    batter: null,
    count: { balls: 0, strikes: 0 },
    outs: [],
    runs: [],
    bases: [null, runner, null],
  },
  after: { score: [0, 0], outs: 0, balls: 0, strikes: 0, bases: [null, runner, null] },
};
function attempt(pickoff: Pickoff, result = over): GameEvent[] {
  return [
    { type: "pickoff", pickoff, n: result.n - 1, pitchNo: 0 },
    { ...result, pickoff },
  ];
}

it("counts repeated throws at a pinch runner once each without inventing a pitch or steal", () => {
  const tag = structuredClone(over);
  tag.n = 5;
  tag.ruling.outs.push({ id: runner.id, how: "tag", credit: ["P", "SS"], at: 2, tick: 51 });
  tag.ruling.bases = tag.after.bases = [null, null, null];
  tag.after.outs = 1;
  const events = [
    placed,
    change,
    ...attempt(move),
    ...attempt({ ...move, result: "out", attempt: 2, tagTick: 51 }, tag),
  ];
  expect(observeMoves(events)).toMatchObject({
    opportunities: 2,
    runnersPresent: 2,
    pitches: 0,
    throwsWithoutPitch: 2,
    tags: 1,
    returns: 1,
    caughtStealing: 0,
  });
  expect(() => observeMoves(events.slice(0, -1))).toThrow("Unfinished");
  expect(() => observeMoves([placed, ...attempt(move)])).toThrow("target absent");
  expect(() => observeMoves(events.map((e) => ({ ...e, pitchNo: 1 })))).toThrow("Pitch number");
});

it("separates an error advance from two awards including a run and excludes a no-pitch walk", () => {
  const wild = structuredClone(over);
  wild.ruling.bases = wild.after.bases = [null, null, runner];
  wild.errors = ["P"];
  const walk = structuredClone(wild);
  walk.n = 4;
  walk.errors = [];
  walk.ruling.batter = "intentionalWalk";
  const first = { ...runner, id: "bat" };
  walk.ruling.bases = walk.after.bases = [first, null, runner];
  const balk = structuredClone(over);
  balk.n = 6;
  balk.ruling.bases = balk.after.bases = [null, first, null];
  balk.ruling.runs = [{ ...runner, battedIn: false }];
  balk.after.score = [1, 0];
  const counts = observeMoves([
    placed,
    change,
    ...attempt({ ...move, result: "advance", miss: "throw", tagTick: null }, wild),
    walk,
    ...attempt({ ...move, base: 3, attempt: 3, result: "excessDisengagement" }, balk),
  ]);
  expect(counts).toMatchObject({
    opportunities: 2,
    runnersPresent: 3,
    returns: 0,
    advances: 1,
    extraBases: 1,
    pickoffErrors: 1,
    misses: 1,
    excessDisengagements: 1,
    awardedBases: 2,
    runs: 1,
  });
});

it("pools counts before dividing by games, team games or opportunities", () => {
  const line = {
    ...observeMoves([]),
    away: 1,
    home: 2,
    runs: 3,
    steals: 1,
    margin: 1,
    oneRunGames: 1,
    winsByFive: 0,
  };
  expect(summarize([line])).toMatchObject({ tagsPerThrow: null, throwsPerOpportunity: null });
  const summary = summarize([
    { ...line, opportunities: 1 },
    {
      ...line,
      home: 6,
      runs: 7,
      margin: 5,
      oneRunGames: 0,
      winsByFive: 1,
      opportunities: 9,
      throwsWithoutPitch: 2,
      returns: 1,
      tags: 1,
    },
  ]);
  expect(summary).toMatchObject({
    games: 2,
    teamGames: 4,
    runsPerTeamGame: 2.5,
    stealsPerTeamGame: 0.5,
    meanMargin: 3,
    oneRunShare: 0.5,
    fivePlusShare: 0.5,
    throwsPerOpportunity: 0.2,
    tagsPerThrow: 0.5,
  });
});

it("resumes an unflagged game with the same next events as an explicit opt-out", () => {
  const half = (enabled?: boolean) => {
    const setup = testSetup(1);
    if (enabled !== undefined) setup.rules.pickoffs = enabled;
    const initial = createGame(setup);
    const running = keepUp(startRunning(initial), advance(initial, { until: "pitch" }));
    const restored = reopened(running);
    expect(restored.game.setup.rules.pickoffs).toBe(enabled);
    const next = advance(restored.game, { until: "half" });
    expect(next.events).toEqual(advance(running.game, { until: "half" }).events);
    return next.events;
  };
  const legacy = half();
  expect(legacy).toEqual(half(false));
  expect(legacy.some((e) => e.type === "pickoff")).toBe(false);
  expect(half(true).some((e) => e.type === "pickoff")).toBe(true);
});

it("rejects unbounded or overlapping groups", () => {
  expect(sampleRange("1", "28000")).toEqual({ first: 28000, pairs: 1 });
  for (const [size, start] of [
    ["0", "0"],
    ["41", "0"],
    ["2", "27999"],
    ["1", "56000"],
    ["1", "-1"],
    ["1.5", "0"],
  ])
    expect(() => sampleRange(size, start)).toThrow();
});
