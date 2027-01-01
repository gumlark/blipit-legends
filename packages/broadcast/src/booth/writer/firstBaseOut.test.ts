import type { RecordedStep } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { firstBaseOut } from "./firstBaseOut";

const force = {
  type: "out",
  n: 4,
  pitchNo: 32,
  out: { id: "H3", how: "force", at: 1, credit: ["A2"], tick: 184 },
} satisfies RecordedStep;
const throwIn = {
  type: "threw",
  n: 2,
  pitchNo: 32,
  by: "A4",
  to: 1,
  tick: 79,
} satisfies RecordedStep;
const assisted = { ...force, out: { ...force.out, credit: ["A4", "A2"] } };

it("stops at the batter's force even if the fielder throws behind another runner later", () => {
  expect(firstBaseOut("H3", [force, { ...throwIn, n: 5, by: "A2", to: 3, tick: 186 }])).toBe(
    "carried",
  );
});

it("distinguishes the throw from the knees from one made standing", () => {
  expect(firstBaseOut("H3", [throwIn, assisted])).toBe("threw");
  expect(firstBaseOut("H3", [{ ...throwIn, fromKnees: true }, assisted])).toBe("knees");
});

it("requires a recorded force on this batter at first", () => {
  expect(firstBaseOut("H3", [])).toBeUndefined();
  expect(firstBaseOut("H4", [force])).toBeUndefined();
  expect(firstBaseOut("H3", [{ ...force, out: { ...force.out, at: 2 } }])).toBeUndefined();
  expect(firstBaseOut("H3", [{ ...force, out: { ...force.out, how: "tag" } }])).toBeUndefined();
  expect(firstBaseOut("H3", [{ ...force, out: { ...force.out, credit: [] } }])).toBeUndefined();
});
