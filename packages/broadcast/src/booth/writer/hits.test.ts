import type { PitchEvent, RecordedPitch } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import type { HandPitch } from "../../testing/handPlays.testHelper";
import { handPitch, handState, move, withRunners } from "../../testing/handPlays.testHelper";
import { fellBetween, whereOut } from "../../timeline/onHits";
import { significanceOf } from "../../timeline/significance";
import { hitReaction } from "./hits";
import { createCommentaryWriter } from "./index";
import { FELL_BETWEEN, FIRST_TO_THIRD, HIT_REACTION, OUT_ON_HIT } from "./phrases/hits";

const onFirst = withRunners(handState(), [true, false, false]);
const onSecond = withRunners(handState(), [false, true, false]);
const batter = onFirst.lineupOrder[0][0];
const runner = onFirst.baseRunnerIds[0]!;

const tookThird = (more: HandPitch = {}): PitchEvent => {
  const { before = onFirst } = more;
  return handPitch({
    before,
    result: "single",
    moves: [move(before, 0, 2), move(before, "batter", 0)],
    ...more,
  });
};
const threwToThird: Partial<RecordedPitch> = {
  steps: [{ n: 1, pitchNo: 1, type: "threw", by: "right-fielder", to: 3, tick: 200 }],
};
/** The runner from first was out there. */
const runnerOut = (outAt?: 1 | 2 | 3, more: HandPitch = {}): PitchEvent => {
  const { before = onFirst } = more;
  return handPitch({
    before,
    result: "single",
    moves: [move(before, 0, "out", outAt), move(before, "batter", 0)],
    ...more,
  });
};
const stretching = (result: "single" | "double", outAt: 1 | 2): PitchEvent =>
  handPitch({ result, moves: [move(handState(), "batter", "out", outAt)] });

const words = (event: PitchEvent, beat: "result" | "aftermath" = "result", available = 7) => {
  const writer = createCommentaryWriter();
  writer.reset(event.before);
  return writer
    .write({
      beat,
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

/** A soft liner that lands 60 metres out, 75 ticks after it was hit, with these fielders near. */
const dropped = (
  fielders: { from: [number, number]; to: [number, number] }[],
  more: HandPitch = {},
): PitchEvent => {
  const row = (when: "from" | "to") =>
    [...fielders.flatMap((one) => one[when]), 0, 1, -60].map((metres) => metres * 100);
  return handPitch({
    result: "single",
    ...more,
    recorded: {
      path: {
        startTick: 0,
        points: [
          [0, 0, 1, 0],
          [75, 0, 0, -60],
        ],
        lands: 75,
        leaves: null,
      },
      track: {
        every: 75,
        from: 0,
        who: fielders.map((_, i) => `fielder-${i}`),
        rows: [row("from"), row("to")],
      },
    },
  });
};
const shortstop = { from: [-6, -45], to: [-1, -57] } as {
  from: [number, number];
  to: [number, number];
};
const centerFielder: typeof shortstop = { from: [2, -85], to: [1, -64] };

describe("a base hit with more to it", () => {
  it("tells of a runner who goes from first to third", () => {
    expect(anyOf(words(tookThird()), FIRST_TO_THIRD.any)).toBe(true);
    const event = tookThird({ recorded: threwToThird });
    expect(anyOf(words(event), FIRST_TO_THIRD.throw)).toBe(true);
  });

  it.each([
    ["the batter at second", stretching("single", 1), OUT_ON_HIT.stretching.second],
    ["the batter at third", stretching("double", 2), OUT_ON_HIT.stretching.third],
    ["a runner at third", runnerOut(2), OUT_ON_HIT.runner.third],
    ["a runner at the plate", runnerOut(3), OUT_ON_HIT.runner.home],
    [
      "a runner for the third out",
      runnerOut(2, { before: { ...onFirst, outs: 2 } }),
      OUT_ON_HIT.runner.third,
    ],
    ["a runner nobody knows where", runnerOut(), OUT_ON_HIT.anywhere],
  ])("tells who was out on the bases, %s", (_, event, bank) => {
    for (const available of [3, 7])
      expect(anyOf(words(event, "result", available), bank), `${available}`).toBe(true);
  });

  it.each([3, 7])("calls the final tag and names the winner in a %i-second gap", (seconds) => {
    const event = runnerOut(2, { before: { ...onFirst, inning: 9, outs: 2, score: [0, 1] } });
    expect(event.endsGame).toBe(true);
    const said = words(event, "result", seconds);
    expect(anyOf(said, OUT_ON_HIT.runner.third), said).toBe(true);
    expect(said).toMatch(/Foxes.*win/i);
  });

  it("tells of the out behind a run too", () => {
    const event = handPitch({
      before: onSecond,
      result: "single",
      moves: [move(onSecond, 1, "home"), move(onSecond, "batter", "out", 1)],
    });
    expect(anyOf(words(event), OUT_ON_HIT.stretching.second)).toBe(true);
  });

  it.each<[where: string, x: number, z: number, at: ReturnType<typeof whereOut>, bank: string[]]>([
    ["the plate", 0.5, -0.5, 3, OUT_ON_HIT.runner.home],
    ["third", -18.5, -19, 2, OUT_ON_HIT.runner.third],
    ["no base", -9.7, -9.7, "between", OUT_ON_HIT.between],
  ])("puts an out at %s there, by where the runner was tagged", (_, x, z, at, bank) => {
    const event = runnerOut(undefined, {
      recorded: {
        steps: [
          {
            n: 1,
            pitchNo: 1,
            type: "out",
            out: { id: runner, how: "tag", credit: [], at: null, tick: 300 },
          },
        ],
        track: {
          every: 100,
          from: 0,
          who: [batter, runner],
          rows: [0, 1, 2, 3].map((i) => [
            0,
            0,
            i === 3 ? x * 100 : 0,
            i === 3 ? z * 100 : 0,
            0,
            0,
            0,
          ]),
        },
      },
    });
    expect(whereOut(event, event.moves[0])).toBe(at);
    expect(anyOf(words(event), bank)).toBe(true);
  });

  it("tells of the out also when it ends the game", () => {
    const before = {
      ...onFirst,
      inning: 9,
      atBat: 0 as const,
      outs: 2,
      score: [0, 3] as [number, number],
    };
    for (let game = 0; game < 12; game++) {
      const event = runnerOut(2, { before: { ...before, gameInstanceId: `game-${game}` } });
      expect(event.endsGame).toBe(true);
      expect(anyOf(words(event), OUT_ON_HIT.runner.third)).toBe(true);
      // With time for both.
      const said = words(event, "result", 12);
      expect(anyOf(said, OUT_ON_HIT.runner.third), said).toBe(true);
      expect(said).toMatch(/(win|over|game)[^.!]*[.!]$/i);
    }
  });

  it("promises nothing from a fly ball with two outs", () => {
    const flyScores = (outs: number) =>
      hitReaction(tookThird({ before: { ...onFirst, outs } }))?.tokens.ifFlyScores;
    expect(flyScores(1)).toBeDefined();
    expect(flyScores(2)).toBeUndefined();
  });

  it("sees a ball drop between two fielders, and only then", () => {
    const bank = Object.values(FELL_BETWEEN).flat();
    const both = [shortstop, centerFielder];
    for (const result of ["single", "double"] as const) {
      const event = dropped(both, { result });
      expect(fellBetween(event)).toBe(true);
      expect(anyOf(words(event), bank)).toBe(true);
    }
    const standing = { ...shortstop, from: shortstop.to };
    for (const event of [
      dropped([centerFielder]),
      dropped([standing, centerFielder]),
      // On the same side of the ball.
      dropped([{ from: [6, -85], to: [2, -64] }, centerFielder]),
      dropped(both, { contact: "hard_grounder" }),
      handPitch({ result: "single" }),
    ]) {
      expect(fellBetween(event)).toBe(false);
      expect(anyOf(words(event), bank)).toBe(false);
    }
  });

  it("keeps still about all of it on an ordinary hit", () => {
    const banks = [...Object.values(FIRST_TO_THIRD).flat(), ...OUT_ON_HIT.anywhere];
    for (const before of [handState(), onFirst, onSecond])
      for (const result of ["single", "double", "triple"] as const)
        expect(anyOf(words(handPitch({ before, result })), banks)).toBe(false);
  });

  it.each([
    ["the extra base", tookThird(), HIT_REACTION.firstToThird],
    ["the out", runnerOut(2), HIT_REACTION.thrownOut],
    ["the ball nobody took", dropped([shortstop, centerFielder]), HIT_REACTION.fellBetween],
  ])("gives Jim something to say about %s", (_, event, bank) => {
    expect(anyOf(words(event, "aftermath"), bank)).toBe(true);
  });
});
