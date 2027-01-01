import { expect, it } from "vitest";

import type { Player } from "../contract";
import type { Dice } from "../random";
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

const race = (weightKg: number, base: 1 | 2, errors: Record<string, number>) =>
  pickoffRace({
    ...input,
    base,
    receiver: { ...input.receiver, body: { weightKg, softness: weightKg === 72 ? 0 : 0.6 } },
    dice: draws(errors),
  });
it("gives the quicker infielder time to cover second on a quick turn", () => {
  const quick = race(72, 2, { turn: -7, pace: 2 });
  const heavy = race(113, 2, { turn: -7, pace: 2 });
  expect(quick.path).toEqual(heavy.path);
  expect(quick.returnTick).toBe(heavy.returnTick);
  expect(quick.miss).toBeNull();
  expect(heavy.miss).toBe("throw");
});
it("uses the same build to chase a ball dropped at first", () => {
  const quick = race(72, 1, { pocket: 4, line: 2.5 });
  const heavy = race(113, 1, { pocket: 4, line: 2.5 });
  expect(quick.loose).toEqual(heavy.loose);
  for (const play of [quick, heavy])
    expect(play).toMatchObject({ miss: "drop", recoveredBy: "1B" });
  expect(quick.recoveryTick!).toBeLessThan(heavy.recoveryTick!);
});
