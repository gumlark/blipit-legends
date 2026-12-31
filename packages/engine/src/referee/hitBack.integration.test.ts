import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { BallPath, FielderNow, LivePlay } from "../contract";
import type { BatPhysics } from "../physics";
import { gloveHandOf } from "../physics/bodies";
import { diceFor } from "../random";
import { type PlayFact, tickPlay } from "./play";

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadPhysics();
});

const RIGHTY = { throws: "R", heightCm: 183 } as const;
const fielder = (id: FielderNow["spot"], x: number, z: number): FielderNow => ({
  ...{ id, spot: id, speed: 7.5, arm: 34, x, z },
  ...{ vx: 0, vz: 0, lunge: null, busyUntil: 0, ran: 0 },
});

const play = (path: BallPath, tick: number, fielders: FielderNow[]): LivePlay => ({
  ...{ tick, start: "contact", away: null, going: null, launch: null, bunt: false, landing: null },
  ...{ foul: false, fielders, outsBefore: 0, outs: [], scored: [], reached: [], firstUp: null },
  ...{ handled: [], errors: [], caught: false, infieldFly: false, over: null, throws: 0, quiet: 0 },
  runners: [],
  ball: { mode: "batted", path },
  control: {},
  track: { who: fielders.map(({ id }) => id), every: 5, from: 0, rows: [] },
  intents: {},
});

const ticks = (now: LivePlay, many: number, drop: Record<string, number> = {}) => {
  const facts: PlayFact[] = [];
  const hands = { physics, hard: {}, wild: {}, drop, pitcher: RIGHTY };
  for (let i = 0; i < many; i++) tickPlay(now, hands, diceFor(3, 1), facts, true);
  return facts;
};

describe("a ball hit back at the pitcher", () => {
  it("isn't his where he stood once he has left", () => {
    const { x, y, z } = gloveHandOf(RIGHTY);
    // It takes a second to get there. Meanwhile he has gone ten metres.
    const path: BallPath = {
      startTick: 0,
      points: [
        [0, 0, y, 0],
        [50, x, y, z],
        [60, x * 1.2, 0, z * 1.2],
      ],
      ...{ lands: 60, leaves: null },
    };
    const facts = ticks(play(path, 40, [fielder("P", 10, z)]), 14);
    expect(facts.filter(({ type }) => type === "fielded")).toEqual([]);
  });

  it.each([
    ["is in the reach of his glove", 0, true],
    ["gets no second try right after he has missed it", 40, false],
  ])("%s", (_, busyUntil, isHis) => {
    const { x, y, z } = gloveHandOf(RIGHTY);
    const path: BallPath = {
      startTick: 0,
      points: [
        [0, 0, y, 0],
        [20, x, y, z],
        [30, x * 1.5, 0, z * 1.5],
      ],
      ...{ lands: 30, leaves: null },
    };
    const facts = ticks(play(path, 12, [{ ...fielder("P", 0, z - 1), busyUntil }]), 16);
    expect(facts.some((fact) => "by" in fact && fact.by === "P")).toBe(isHis);
  });

  /** Down in front of the mound, off him or not, and foul in front of first base. */
  const wide = (struck: boolean): BallPath => ({
    startTick: 0,
    points: [
      [0, 0, 1, 0],
      [20, -0.5, 0, -16.5],
      [80, 14, 0, -10],
      [100, 15, 0, -9],
    ],
    ...{ lands: 20, leaves: null },
    ...(struck && { strikes: [{ tick: 20, id: "pitcher:shin:left", kind: "cloth" }] }),
  });

  it.each([
    [true, null],
    [false, "foul"],
  ])("stays fair when it comes off him and is picked up over the line: %s", (struck, over) => {
    const now = play(wide(struck), 78, [fielder("1B", 14, -10)]);
    ticks(now, 1);
    expect(now.over).toBe(over);
    if (struck) expect(now.ball).toMatchObject({ mode: "held", by: "1B" });
  });

  it.each([
    [true, null],
    [false, "foul"],
  ])("stays fair when it pops off him and is dropped over the line: %s", (struck, over) => {
    const popped: BallPath = {
      ...wide(struck),
      points: [
        [0, 0, 1, 0],
        [20, -0.5, 1, -16.5],
        [50, 7, 5, -13],
        [80, 14, 1.2, -10],
        [90, 15, 0, -9],
      ],
      lands: 90,
    };
    const now = play(popped, 78, [fielder("1B", 14, -10)]);
    const facts = ticks(now, 1, { "1B": 1 });
    expect(facts).toContainEqual(expect.objectContaining({ type: "misplayed", by: "1B" }));
    expect(now.over).toBe(over);
  });
});
