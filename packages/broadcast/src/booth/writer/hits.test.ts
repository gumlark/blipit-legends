import type { PitchEvent, RunnerMove } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { significanceOf } from "../../timeline/significance";
import { handPitch } from "../testing/hand.testHelper";
import { makeNamedMatchup } from "../testing/transcript";
import { hitReaction } from "./hits";
import { createCommentaryWriter } from "./index";
import { FIRST_TO_THIRD, OUT_ON_HIT } from "./phrases/hits";

const initial = makeNamedMatchup(4);
const onFirst = initial.lineupOrder[0][8]!;

const single = (moves: RunnerMove[], more: Partial<PitchEvent> = {}): PitchEvent =>
  handPitch(initial, {
    after: initial,
    outcome: "in_play",
    swung: true,
    contact: "line_drive",
    result: "single",
    moves,
    ...more,
  });
const toThird: RunnerMove = { playerId: onFirst, from: 0, to: 2 };
const recorded = { flight: { spot: { x: 0, y: 0 } }, steps: [{ type: "threw", to: 3 }] };
const threw = { recorded } as unknown as Partial<PitchEvent>;
const outAt = (bag?: 1 | 2 | 3, from: RunnerMove["from"] = 0) =>
  single([{ playerId: null, from, to: "out", ...(bag && { outAt: bag }) }], { outs: 1 });

const words = (event: PitchEvent, available = 7) => {
  const writer = createCommentaryWriter();
  writer.reset(event.before);
  return writer
    .write({
      beat: "result",
      event,
      presented: event.after,
      available,
      style: "television",
      significance: significanceOf(event),
      ball: { toward: "center", fielder: "CF", great: null },
    })
    .map(({ text }) => text)
    .join(" ");
};
const anyOf = (text: string, bank: readonly string[]) =>
  bank.some((line) => text.includes(line.replace(/^(.*\{\w+\} |\{\w+\})/, "")));
const BANKS = [
  ...Object.values(OUT_ON_HIT.stretching).flat(),
  ...Object.values(OUT_ON_HIT.runner).flat(),
  ...OUT_ON_HIT.anywhere,
];

describe("a base hit with more to it", () => {
  it("tells of a runner who goes from first to third", () => {
    const plain = words(single([toThird]));
    expect(anyOf(plain, FIRST_TO_THIRD.any), plain).toBe(true);
    const thrown = words(single([toThird], threw));
    expect(anyOf(thrown, FIRST_TO_THIRD.throw), thrown).toBe(true);
  });

  it("tells who was out on the bases, also when it ends the inning or a run came in", () => {
    for (const event of [outAt(2), outAt(1, "batter"), { ...outAt(2), endsHalf: true }]) {
      const said = words(event, 3);
      expect(anyOf(said, BANKS), said).toBe(true);
    }
    const scored = words({ ...outAt(2), runs: 1 });
    expect(anyOf(scored, BANKS), scored).toBe(true);
  });

  it("tells of the out also when it ends the game", () => {
    const after = { ...initial, score: [0, 3] as [number, number], gameOver: true };
    const last = { ...outAt(2), after, endsHalf: true, endsGame: true };
    const said = words(last);
    expect(anyOf(said, BANKS), said).toBe(true);
    expect(said).toMatch(/(win|over|game)[^.!]*[.!]$/i);
  });

  it("promises nothing from a fly ball with two outs", () => {
    const bank = (outs: number) =>
      hitReaction(single([toThird], { after: { ...initial, outs } }))?.tokens.ifFlyScores;
    expect(bank(1)).toBeDefined();
    expect(bank(2)).toBeUndefined();
  });

  it("names the base a runner was out at, and no base when nobody knows it", () => {
    expect(words(outAt(2))).toMatch(/third/);
    expect(words(outAt(3))).toMatch(/plate|home/);
    expect(anyOf(words(outAt()), OUT_ON_HIT.anywhere)).toBe(true);
  });

  it("keeps still about all of it on an ordinary hit", () => {
    const said = words(single([{ playerId: onFirst, from: 0, to: 1 }]));
    expect(anyOf(said, [...Object.values(FIRST_TO_THIRD).flat(), ...BANKS]), said).toBe(false);
  });
});
