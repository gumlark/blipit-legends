import type { PickoffEvent } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { makeNamedMatchup } from "../booth/testing/transcript";
import { playerName } from "../components/gameFacts";
import { pickHighlights, rememberPlays } from "./bestPlays";
import { describeHighlight, scorebugThen } from "./describe";

const initial = makeNamedMatchup(4);
const runner = initial.lineupOrder[0]![3]!;

/** A throw to first written by hand, with what it did to the count of outs and runs. */
const attempt = (
  result: PickoffEvent["pickoff"]["result"],
  { final = false, runs = 0 } = {},
): PickoffEvent => {
  const outs = result === "out" ? 1 : 0;
  const before = {
    ...initial,
    baseLayout: [1, 0, 0] as [1, 0, 0],
    baseRunnerIds: [runner, null, null] as [string, null, null],
    ...(final ? { inning: 9, outs: 2, score: [0, 1] as [number, number] } : {}),
  };
  const after = {
    ...before,
    outs: before.outs + outs,
    score: [before.score[0] + runs, before.score[1]] as [number, number],
    gameOver: final,
  };
  return {
    kind: "pickoff",
    seq: 1,
    before,
    after,
    inning: before.inning,
    battingTeam: 0,
    batterId: initial.lineupOrder[0]![0]!,
    pitcherId: initial.rosterPitchers[1]![0]!,
    pickoff: { result, base: 1, runner, miss: null } as PickoffEvent["pickoff"],
    moves: runs ? [{ playerId: runner, from: 2, to: "home" }] : [],
    outs,
    runs,
    endsHalf: final,
    endsGame: final,
  };
};

it("keeps routine returns, drops and scoreless advances out of the reel", () => {
  const events = (["return", "return", "advance"] as const).map((result) => attempt(result));
  expect(rememberPlays([], events)).toEqual([]);
});

it("limits repeated tags but still shows the final out and the runner at the bag", () => {
  const tag = attempt("out");
  const final = { ...attempt("out", { final: true }), seq: 9 };
  expect(final.endsGame).toBe(true);
  const tags = Array.from({ length: 8 }, (_, seq) => ({ ...tag, seq }));
  const kept = rememberPlays([], [...tags, final]);
  expect(pickHighlights(kept).map(({ seq }) => seq)).toEqual([0, 9]);
  expect(describeHighlight(final, true)).toMatchObject({
    title: "Final out: picked off at first",
    detail: playerName(initial, 0, runner),
  });
  expect(scorebugThen(final, true)).toMatchObject({ inning: 9, half: 0, outs: 3 });
});

it("keeps a go-ahead award and the final tag over a routine tag", () => {
  const award = attempt("excessDisengagement", { runs: 1 });
  const goAhead = {
    ...award,
    seq: 7,
    inning: 8,
    endsGame: false,
    before: { ...award.before, inning: 8 },
    after: { ...award.after, inning: 8, gameOver: false },
  };
  const final = { ...attempt("out", { final: true }), seq: 8 };
  const picked = pickHighlights(rememberPlays([], [attempt("out"), goAhead, final]));
  expect(picked.map(({ seq }) => seq)).toEqual([7, 8]);
  expect(describeHighlight(goAhead, true).title).toBe("Disengagement violation");
});
