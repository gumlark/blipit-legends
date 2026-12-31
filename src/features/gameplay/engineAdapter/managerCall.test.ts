import { describe, expect, it } from "vitest";

import { callOf, isSettled, resultOf } from "./managerCall";
import type { Play } from "./play";

type Decided = Parameters<typeof callOf>[0];

describe("the decisions that are followed up", () => {
  const decided = (event: Partial<Decided>) => callOf(event as Decided);

  it.each([
    [
      { kind: "steal", by: "person", value: "go" },
      { kind: "steal", answer: "yes" },
    ],
    [
      { kind: "steal", by: "person", value: "stay" },
      { kind: "steal", answer: "no" },
    ],
    [
      { kind: "steal", by: "timeout", value: "stay" },
      { kind: "steal", answer: "late" },
    ],
    [
      { kind: "intentionalWalk", by: "person", value: "walk" },
      { kind: "intentionalWalk", answer: "yes" },
    ],
    [
      { kind: "intentionalWalk", by: "person", value: "pitch" },
      { kind: "intentionalWalk", answer: "no" },
    ],
    [{ kind: "steal", by: "computer", value: "go" }, null],
    [{ kind: "bunt", by: "person", value: "go" }, null],
  ])("%o", (event, call) => {
    expect(decided(event as Partial<Decided>)).toEqual(call);
  });
});

describe("the words for a result", () => {
  const play = (over: object, call: Play["call"] = null) =>
    ({
      call,
      over: { batter: "A1", ruling: { batter: null, outs: [] }, ...over },
    }) as unknown as Play;
  const noSteal = { kind: "steal", answer: "no" } as const;
  const steal = { kind: "steal", answer: "yes" } as const;
  const pitchTo = { kind: "intentionalWalk", answer: "no" } as const;

  it.each([
    ["out", "The pitcher picked a runner off."],
    ["return", "The pitcher threw to a base first."],
    ["advance", "A runner moved up on the pitcher's throw."],
  ])("a throw to a base that ends in %s", (result, words) => {
    expect(resultOf(noSteal, play({ pickoff: { result } }))).toContain(words);
  });

  it("does not say that a runner who only went back moved up", () => {
    expect(resultOf(steal, play({ pickoff: { result: "return" } }))).toBe(
      "Your call: steal. The runner went back to the base.",
    );
  });

  it.each([
    [true, "Your call: steal. It worked: the runner is safe."],
    [false, "Your call: steal. It didn't work: the runner was caught and is out."],
  ])("tells whether a steal worked: %s", (safe, words) => {
    expect(resultOf(steal, play({ steal: { safe } }, "ball"))).toBe(words);
  });

  it("tells a strikeout on which the batter reached base", () => {
    const ruling = { batter: "strikeout", outs: [] };
    expect(resultOf(noSteal, play({ ruling }, "swingingStrike"))).toMatch(/batter reached base\.$/);
  });

  it("tells why a steal didn't count, and a balk from a throw", () => {
    const hit = play({ ruling: { batter: "hitByPitch", outs: [] } }, "hitBatter");
    expect(resultOf(steal, hit)).toBe(
      "Your call: steal. The pitch hit the batter. It didn't count as a steal.",
    );
    expect(resultOf(steal, play({ pickoff: { result: "excessDisengagement" } }))).toMatch(
      /threw over too often/,
    );
  });

  it("tells a double play, a home run and a last out that let the batter on", () => {
    const outs = [{ id: "A2" }, { id: "A1" }];
    expect(resultOf(noSteal, play({ ruling: { batter: null, outs } }, "inPlay"))).toMatch(
      /double play/,
    );
    expect(resultOf(pitchTo, play({ ruling: { batter: "homeRun", outs: [] } }, "inPlay"))).toMatch(
      /home run/,
    );
    const choice = play({ ruling: { batter: "fieldersChoice", outs: [{ id: "A2" }] } }, "inPlay");
    expect(resultOf(pitchTo, choice, { sidesChanged: true })).toBe(
      "Your call: pitch to the batter. The batter reached base. That ended the inning.",
    );
  });

  it("tells an out on the bases rather than the pitch it came on", () => {
    const caught = play({ ruling: { batter: null, outs: [{ id: "A2" }] } }, "ball");
    expect(resultOf(pitchTo, caught, { sidesChanged: true })).toBe(
      "Your call: pitch to the batter. A runner was thrown out. That ended the inning.",
    );
  });

  it("waits for the end of the turn at bat, or of the inning", () => {
    const now = { signOn: false, sidesChanged: false };
    const strike = play({}, "calledStrike");
    expect(isSettled(pitchTo, strike, now)).toBe(false);
    expect(isSettled(noSteal, strike, now)).toBe(true);
    expect(isSettled(steal, strike, { ...now, signOn: true })).toBe(false);
    expect(isSettled(pitchTo, play({ ruling: { batter: "single", outs: [] } }), now)).toBe(true);
    const pickedOff = play({ pickoff: { result: "out" } });
    expect(isSettled(pitchTo, pickedOff, { ...now, sidesChanged: true })).toBe(true);
    expect(resultOf(pitchTo, pickedOff, { sidesChanged: true })).toBe(
      "Your call: pitch to the batter. The pitcher picked a runner off. That ended the inning.",
    );
  });
});
