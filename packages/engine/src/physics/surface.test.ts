import { expect, it } from "vitest";

import type { Weather } from "../contract";
import { BAG_AT, READY } from "./field";
import { slideFriction } from "./surface";

const conditions = (wetness: number, turf: "grass" | "synthetic" = "grass"): Weather => ({
  wind: [0, 0],
  celsius: 20,
  wetness,
  park: { turf },
});

it("uses the dirt around second even on synthetic turf and keeps older games dry", () => {
  expect(slideFriction(undefined, BAG_AT[2])).toBe(0.4);
  expect(slideFriction(conditions(0, "synthetic"), BAG_AT[2])).toBe(0.4);
  expect(slideFriction(conditions(1), BAG_AT[2])).toBeCloseTo(0.29);
  expect(slideFriction(conditions(1), READY.CF)).toBeLessThan(
    slideFriction(conditions(0), READY.CF),
  );
  expect(slideFriction(conditions(1, "synthetic"), READY.CF)).toBeGreaterThan(
    slideFriction(conditions(1), READY.CF),
  );
});

it("bounds invalid water readings and respects the warning track", () => {
  const day = conditions(0);
  day.park!.warningTrackWidth = 6;
  expect(slideFriction(day, [0, -120])).toBe(0.4);
  for (const water of [NaN, Infinity, -1, 4])
    expect(slideFriction(conditions(water), READY.CF)).toBeGreaterThan(0.2);
});
