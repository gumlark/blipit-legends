import { beforeEach, expect, it, vi } from "vitest";

import { ballAt, crossingFirst, isOnBag, LEG, roundBag } from "../physics";
import { runnerBrain } from "./run";
import { type FieldView, type Reading, type Runner, runnerTo } from "./view";

vi.mock(
  "../physics",
  () =>
    ({
      ballAt: vi.fn<typeof ballAt>(),
      crossingFirst: vi.fn<typeof crossingFirst>(),
      isOnBag: vi.fn<typeof isOnBag>(),
      roundBag: vi.fn<typeof roundBag>(),
      LEG: 27.432,
      TICKS: 50,
    }) satisfies Pick<
      typeof import("../physics"),
      "ballAt" | "crossingFirst" | "isOnBag" | "roundBag" | "LEG" | "TICKS"
    >,
);

vi.mock(
  "./view",
  () =>
    ({
      runnerTo: vi.fn<typeof runnerTo>(),
      TAG: 0.2,
    }) satisfies Pick<typeof import("./view"), "runnerTo" | "TAG">,
);

const runner: Runner = {
  id: "runner",
  from: 2,
  touched: 2,
  along: 2 * LEG + 5,
  pace: 0,
  speed: 8,
  starts: 0,
  mustReturn: false,
  done: null,
};
const path = { startTick: 0, lands: 0, points: [[0, 0, 0, -40]] as const, leaves: null };
const ground: FieldView["ball"] = { mode: "batted", path };
const race = (me: Runner, ball: FieldView["ball"], spare: number) => {
  const view: FieldView = {
    tick: 20,
    outs: 1,
    caught: false,
    throws: 0,
    going: null,
    bunt: false,
    dares: 0,
    ball,
    fielders: [],
    runners: [me],
    forced: {},
    intents: {},
  };
  const read: Reading = {
    ball,
    chaser: "SS",
    meetAt: [0, -40],
    meetIn: 0.4,
    inAir: false,
    shortBy: 99,
    stretch: {},
    backup: null,
    backupAt: [0, 0],
    relay: null,
    cover: {},
    ballTo: () => 3 + spare,
    coverIn: () => 0,
  };
  return (changes: Partial<FieldView> = {}) => runnerBrain({ ...view, ...changes }, read, me.id).do;
};
beforeEach(() => {
  vi.mocked(roundBag).mockReturnValue(6.93);
  vi.mocked(runnerTo).mockReturnValue(3);
  vi.mocked(crossingFirst).mockReturnValue(false);
  vi.mocked(isOnBag).mockReturnValue(false);
  vi.mocked(ballAt).mockReturnValue({ x: 0, z: -40, height: 0, landed: true });
});

it("holds a secondary lead on a grounder until the fielder controls it", () => {
  const decide = race(runner, ground, -1);
  expect(decide()).toBe("hold");
  expect(decide({ forced: { runner: 3 } })).toBe("advance");
  expect(race(runner, { mode: "held", by: "SS", since: 19 }, -1)()).toBe("retreat");
  expect(race({ ...runner, mustReturn: true }, ground, -1)()).toBe("retreat");
  expect(race(runner, ground, 0.5)()).toBe("advance");
});

it.each([8, 9.3])(
  "doesn't penalize a faster hitter taking the same turn at second (speed %s)",
  (speed) => {
    vi.mocked(isOnBag).mockReturnValue(true);
    const batter: Runner = { ...runner, from: 0, along: 2 * LEG, pace: 6.93, speed };
    expect(race(batter, ground, -0.05)()).toBe("advance");
    expect(race({ ...batter, pace: 5.99 }, ground, -0.05)()).toBe("hold");
    expect(race(batter, ground, -0.25)()).toBe("hold");
  },
);

it("accounts for the tag at third when rounding second at speed", () => {
  vi.mocked(isOnBag).mockReturnValue(true);
  const batter: Runner = { ...runner, from: 0, along: 2 * LEG, pace: 7 };
  expect(race(batter, ground, -0.05)()).toBe("advance");
  expect(race(batter, ground, -0.25)()).toBe("hold");
  expect(race({ ...batter, pace: 0 }, ground, -0.05)()).toBe("hold");
  const blocked = { ...runner, id: "lead", from: 3 as const, touched: 3 as const, along: 3 * LEG };
  expect(race(batter, ground, -0.05)({ runners: [blocked, batter] })).toBe("hold");
});

it.each([0, 2])(
  "protects the double with %i outs while the hitter can still stop on second",
  (outs) => {
    vi.mocked(isOnBag).mockReturnValue(true);
    const batter: Runner = { ...runner, from: 0, along: 2 * LEG, pace: 7 };
    // The intent to reach second is still on the board on the tick the batter touches it.
    const intents: FieldView["intents"] = { runner: { do: "advance" } };
    const close = race(batter, ground, 0.15);
    expect(close({ outs, intents })).toBe("hold");
    expect(close({ outs: 1, intents })).toBe("advance");
    expect(close({ outs, intents, dares: 0.12 })).toBe("advance");
    expect(race(batter, ground, 0.35)({ outs, intents })).toBe("advance");
  },
);

it.each([0, 2])("still counts the tag once past second with %i outs", (outs) => {
  const batter: Runner = { ...runner, from: 0, along: 2 * LEG + 6, pace: 7 };
  const intents: FieldView["intents"] = { runner: { do: "advance" } };
  expect(race(batter, ground, 0)({ outs, intents })).toBe("advance");
  expect(race(batter, ground, -0.35)({ outs, intents })).toBe("retreat");
});
