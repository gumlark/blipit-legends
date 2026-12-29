import type { EventOf } from "@blipit/engine";
import { expect, it } from "vitest";

import {
  type MarginEvidence,
  marginReport,
  placedOutcome,
} from "../../../scripts/physics/regulationMargins";

const zeros = (n: number): number[] => Array(n).fill(0);
const skip: MarginEvidence = {
  away: [1, ...zeros(7), 1],
  home: [3, ...zeros(7)],
  walkOff: false,
  placed: [],
};
const final = { away: 2, home: 3, inning: 9 };

it("keeps an unplayed bottom ninth distinct from a scoreless half", () => {
  const report = marginReport([{ ...final, evidence: skip }]);
  const bucket = report.regulation.oneRun;
  expect(bucket).toMatchObject({
    games: 1,
    unknown: 0,
    observed: {
      through8: { 2: 1 },
      top9: { 1: 1 },
      through9: { skipped: 1 },
      walkOffs: 0,
    },
  });
  expect(bucket.observed?.innings[1]).toEqual({ halves: 2, threePlus: 1 });
  expect(bucket.observed?.innings[9]).toEqual({ halves: 1, threePlus: 0 });
});

it("keeps signed margins and separates regulation walk-offs from extra innings", () => {
  const report = marginReport([
    {
      ...final,
      home: 4,
      evidence: { ...skip, home: [1, ...zeros(7), 3], walkOff: true },
    },
    {
      away: 7,
      home: 2,
      inning: 10,
      evidence: {
        away: [...skip.away, 5],
        home: [...zeros(8), 2, 0],
        walkOff: false,
        placed: ["scored", "out"],
      },
    },
    {
      ...final,
      inning: 10,
      evidence: {
        away: [...skip.away, 0],
        home: [...zeros(8), 2, 1],
        walkOff: true,
        placed: ["left", "scored"],
      },
    },
  ]);
  expect(report.regulation.twoToFour.observed).toMatchObject({
    through8: { 0: 1 },
    top9: { "-1": 1 },
    through9: { 2: 1 },
    walkOffs: 1,
  });
  expect(report.extras.fivePlus.observed).toMatchObject({
    through8: { "-1": 1 },
    top9: { "-2": 1 },
    through9: { 0: 1 },
    walkOffs: 0,
    placed: { away: { scored: 1 }, home: { out: 1 } },
    innings: { 10: { halves: 2, threePlus: 1 } },
  });
  expect(report.extras.oneRun.observed).toMatchObject({
    walkOffs: 1,
    placed: { away: { left: 1 }, home: { scored: 1 } },
  });
});

it("keeps historical and truncated games out of observed denominators", () => {
  const old = marginReport([final, { ...final, evidence: { ...skip, away: zeros(8) } }]);
  expect(old.regulation.oneRun).toEqual({ games: 2, unknown: 2, observed: null });
  const mixed = marginReport([final, { ...final, evidence: skip }]);
  expect(mixed.regulation.oneRun).toMatchObject({
    games: 2,
    unknown: 1,
    observed: { through8: { 2: 1 } },
  });
  const extra = { away: 0, home: 1, inning: 10 };
  const missing = { away: zeros(10), home: [...zeros(9), 1], walkOff: true, placed: [] };
  expect(marginReport([{ ...extra, evidence: missing }]).extras.oneRun.unknown).toBe(1);
});

it("rejects contradictory finals and extra innings without a tie", () => {
  expect(() => marginReport([{ ...final, away: 1, evidence: skip }])).toThrow();
  expect(() =>
    marginReport([
      {
        ...final,
        inning: 10,
        evidence: {
          ...skip,
          away: [...skip.away, 0],
          home: [...skip.home, 0, 0],
          walkOff: true,
          placed: ["left", "left"],
        },
      },
    ]),
  ).toThrow();
});

it("follows a pinch runner and counts only the scored ruling for that runner", () => {
  const start: EventOf<"halfStart"> = {
    type: "halfStart",
    inning: 10,
    batting: 0,
    runnerOnSecond: "placed",
    n: 1,
    pitchNo: 0,
  };
  const change: EventOf<"changed"> = {
    type: "changed",
    as: "run",
    side: 0,
    out: "placed",
    in: "pinch",
    stays: false,
    by: "computer",
    n: 2,
    pitchNo: 0,
  };
  const over: EventOf<"playOver"> = {
    type: "playOver",
    n: 3,
    pitchNo: 1,
    batting: 0,
    batter: "bat",
    pitcher: "P",
    fieldedBy: null,
    steal: null,
    away: null,
    errors: [],
    launch: null,
    landing: null,
    track: null,
    ruling: {
      batter: null,
      count: { balls: 0, strikes: 0 },
      outs: [],
      runs: [{ id: "pinch", pitcher: "P", earned: false, battedIn: false }],
      bases: [null, null, null],
    },
    after: { score: [1, 0], outs: 0, balls: 0, strikes: 0, bases: [null, null, null] },
  };
  const end: EventOf<"halfEnd"> = { type: "halfEnd", inning: 10, batting: 0, n: 4, pitchNo: 1 };
  expect(placedOutcome([start, change, over, end])).toBe("scored");
  expect(placedOutcome([start, change, over])).toBeNull();
  expect(placedOutcome([over, end])).toBeNull();
  expect(placedOutcome([start, over, end])).toBeNull();
  const tagged: EventOf<"playOver"> = {
    ...over,
    ruling: {
      ...over.ruling,
      runs: [],
      outs: [{ id: "pinch", how: "tag", credit: ["C"], at: 4, tick: 10 }],
    },
  };
  expect(placedOutcome([start, change, tagged, end])).toBe("out");
  expect(placedOutcome([start, { ...change, as: "bat" }, over, end])).toBe("left");
});
