import type { SlideTrack } from "@blipit/engine";
import type { RecordedStep } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { leadSlide } from "./leadSlide";

const thrown = {
  n: 3,
  pitchNo: 70,
  type: "threw",
  by: "LF",
  to: 3,
  tick: 292,
} satisfies RecordedStep;
const hook: SlideTrack = {
  runner: "lead",
  bag: 3,
  kind: "hook",
  start: 322,
  contact: 339.34,
  way: 1,
  points: [],
};

it("follows the return to the runner sliding into its target", () => {
  expect(leadSlide("batter", [thrown], [hook])).toBe(hook);
  expect(leadSlide("batter", [], [hook])).toBeUndefined();
  expect(leadSlide("batter", [{ ...thrown, to: 2 }, thrown], [hook])).toBeUndefined();
  const underway = { ...hook, start: 285 };
  expect(leadSlide("batter", [thrown], [underway])).toBe(underway);
  expect(leadSlide("batter", [thrown], [{ ...underway, contact: 291.99 }])).toBeUndefined();
  expect(leadSlide("batter", [thrown], [{ ...hook, contact: undefined }])).toBeUndefined();
});

it("keeps the batter's race to second when both runners slide", () => {
  const second: SlideTrack = { ...hook, runner: "batter", bag: 2, start: 357, contact: 379 };
  expect(leadSlide("batter", [thrown], [hook, second])).toBeUndefined();
  expect(leadSlide("batter", [{ ...thrown, to: 2 }], [second])).toBeUndefined();
});
