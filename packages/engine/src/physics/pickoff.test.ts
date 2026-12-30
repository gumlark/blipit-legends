import { expect, it } from "vitest";

import type { Player } from "../contract";
import { type Dice, diceFor } from "../random";
import { ballAt, TICKS } from "./ball";
import { BAG_AT, distance } from "./field";
import { pickoffRace } from "./pickoff";

const player = (id: string): Player => ({
  id,
  name: id,
  throws: "R",
  bats: "R",
  ratings: {
    contact: 0,
    power: 0,
    speed: 0,
    stamina: 0,
    control: 0,
    velocity: 0,
    movement: 0,
    fielding: 0,
  },
});

const draws = (errors: Record<string, number> = {}): Dice => ({
  chance: () => {
    throw new Error("No outcome roll");
  },
  normal: (...key) => errors[String(key[2])] ?? 0,
});

const input = {
  base: 1 as const,
  pitcher: player("pitcher"),
  receiver: player("receiver"),
  runner: player("runner"),
  lead: 3.2,
  dice: draws(),
};

it.each([1, 2, 3] as const)("delivers a reachable throw to base %i before a sweep", (base) => {
  const race = pickoffRace({ ...input, base });
  const catchAt = ballAt(race.path, race.catchTick);
  expect(race.path.startTick).toBe(race.releaseTick);
  expect(race.readTick!).toBeGreaterThan(0);
  expect(race.readTick!).toBeLessThan(race.returnTick);
  expect(race.releaseTick).toBeGreaterThan(0);
  expect(race.catchTick).toBeGreaterThan(race.releaseTick);
  expect(distance([catchAt.x, catchAt.z], BAG_AT[base])).toBeLessThan(0.002);
  expect(catchAt.height).toBeCloseTo(0.81, 2);
  expect(race.tagTick).toBeGreaterThan(race.catchTick);
  expect(race.miss).toBeNull();
  expect(race.tagPoint).not.toBeNull();
  expect(race.recoveryTick).toBeUndefined();
});

it("the same throw can beat a long lead and lose to a short one", () => {
  const short = pickoffRace({ ...input, lead: 1.5 });
  const long = pickoffRace({ ...input, lead: 5.2 });
  expect(short.path).toEqual(long.path);
  expect(short.dive).toBe(false);
  expect(long.dive).toBe(true);
  expect(short.returnTick).toBeLessThan(short.tagTick!);
  expect(long.returnTick).toBeGreaterThan(long.tagTick!);
  expect(long.tagTick).toBeGreaterThan(long.catchTick);
});

it("a missed throw rolls beyond the bag but a glancing drop can be recovered nearby", () => {
  const wild = pickoffRace({ ...input, dice: draws({ line: 5 }) });
  const drop = pickoffRace({ ...input, dice: draws({ pocket: 4 }) });
  expect(wild.miss).toBe("throw");
  expect(wild.loose).toBeUndefined();
  expect(drop.miss).toBe("drop");
  expect(drop.recoveredBy).toBe("1B");
  expect(wild.recoveredBy).toBeDefined();
  expect(drop.loose?.startTick).toBe(drop.catchTick);
  for (const race of [wild, drop]) {
    expect(race.tagTick).toBeNull();
    expect(race.tagPoint).toBeNull();
    expect(race.recoveryTick).toBeGreaterThan(race.catchTick);
  }
  expect(drop.recoveryTick! - drop.catchTick).toBeLessThan(2 * TICKS);
  expect(wild.recoveryTick!).toBeGreaterThan(drop.recoveryTick!);
});

it("repeats the whole trajectory and race for a keyed move", () => {
  expect(pickoffRace({ ...input, dice: diceFor(37, 27) })).toEqual(
    pickoffRace({ ...input, dice: diceFor(37, 27) }),
  );
});
