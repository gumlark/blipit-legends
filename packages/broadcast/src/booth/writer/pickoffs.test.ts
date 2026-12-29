import { describe, expect, it } from "vitest";

import { createDeck } from "./deck";
import { PICKOFF_COLOR } from "./phrases/pickoffs";
import { penalty, pickoffResult, throwOver } from "./pickoffs";

const booth = (available = 12) => ({ deck: createDeck("pickoffs"), available });
const base = {
  moves: [],
  runs: 0,
  endsHalf: false,
  endsGame: false,
};
const back = { attempt: 1, result: "return", dive: false, miss: null } as const;
const move = { from: 0, to: 1, playerId: "runner" } as const;

describe("the pickoff call", () => {
  it("names just the target at release and drops a late throw", () => {
    for (const target of [1, 2, 3] as const) {
      const [call] = throwOver(booth(), target);
      expect(call.text).toBe(
        ["", "Throw to first!", "Throw to second!", "Throw to third!"][target],
      );
      expect(call.within).toBe(600);
    }
  });

  it("calls a return without guessing a penalty from the attempt number", () => {
    const said = (attempt: number, dive: boolean, seconds = 12) =>
      pickoffResult(booth(seconds), { ...base, pickoff: { ...back, attempt, dive } });
    expect(said(1, false)).toHaveLength(1);
    expect(said(1, true)[1]).toMatchObject({
      text: PICKOFF_COLOR.dive,
      speaker: "color",
      reply: true,
    });
    expect(said(2, false)[1].text).toBe(PICKOFF_COLOR.second);
    expect(said(2, true, 1)).toHaveLength(1);
    expect(said(3, false)).toEqual(said(1, false));
  });

  it("calls a tag, never a caught stealing, even on a third throw", () => {
    const event = { ...base, pickoff: { ...back, attempt: 3, result: "out" as const } };
    const lines = pickoffResult(booth(), event);
    expect(lines[0].text).toMatch(/picked him off|tag/i);
    expect(lines[1].text).toBe(PICKOFF_COLOR.tag);
    const last = pickoffResult(booth(), { ...event, endsHalf: true, endsGame: true });
    expect(last.at(-1)?.text).toMatch(/ball game/);
    expect(last.every((line) => line.speaker === "play_by_play")).toBe(true);
  });

  it("distinguishes a wild throw, a drop and an adjudicated balk", () => {
    const wild = { ...back, result: "advance", miss: "throw", attempt: 2 } as const;
    const event = { ...base, pickoff: wild };
    expect(pickoffResult(booth(), event).map((l) => l.text)).toEqual(["The throw gets away!"]);
    const lines = pickoffResult(booth(), { ...event, moves: [move] });
    expect(lines.map((l) => l.text)).toEqual([
      "The throw gets away!",
      "And the runner moves up to second.",
      PICKOFF_COLOR.reset,
    ]);
    const walkoff = pickoffResult(booth(), {
      ...event,
      pickoff: { ...wild, miss: "drop" },
      endsGame: true,
      runs: 1,
    });
    expect(walkoff.map((l) => l.text)).toEqual(["He dropped it!", "The winning run is home!"]);
    const balk = pickoffResult(booth(), {
      ...base,
      pickoff: { ...back, result: "excessDisengagement", attempt: 3 },
      moves: [move],
    });
    expect(balk[0].text).toMatch(/disengagements.*balk/);
  });

  it("keeps a dropped return separate from an advancement or charged error", () => {
    const drop = { ...back, miss: "drop", dive: true } as const;
    const lines = pickoffResult(booth(), { ...base, pickoff: drop });
    expect(lines[0].text).toBe("He dropped it!");
    expect(lines[1].text).toMatch(/back/i);
    expect(lines).toHaveLength(2);
    const late = pickoffResult(booth(1), { ...base, pickoff: drop });
    expect(late).toHaveLength(1);
    expect(late[0].text).toMatch(/back/i);
    const event = {
      ...base,
      moves: [{ ...move, from: 1, to: 2 } as const],
      pickoff: { ...drop, result: "advance" as const },
    };
    const call = (error: boolean) =>
      pickoffResult(booth(), { ...event, error }).map((line) => line.text);
    expect(call(false)).toEqual(["He dropped it!", "And the runner moves up to third."]);
    expect(call(true)).toEqual([...call(false), "That's an error."]);
  });

  it("keeps the tag and actual movement audible when a saved pack lacks the new lines", () => {
    const saved = {
      deck: createDeck("originals", {
        active: () => true,
        has: (text) => ["Out at the bag!", "And the runner moves up to second."].includes(text),
      }),
      available: 12,
    };
    expect(throwOver(saved, 2)).toMatchObject([{ text: "Throw to second!", unrecorded: true }]);
    const tagged = pickoffResult(saved, { ...base, pickoff: { ...back, result: "out" } });
    expect(tagged.map((line) => line.text)).toEqual(["Out at the bag!"]);
    const advanced = pickoffResult(saved, {
      ...base,
      pickoff: { ...back, result: "advance", miss: "throw", attempt: 2 },
      moves: [move],
    });
    expect(advanced).toMatchObject([
      { text: "The throw gets away!", unrecorded: true },
      { text: "And the runner moves up to second." },
    ]);
    expect(advanced[1].unrecorded).toBeUndefined();
  });

  it("names only the penalty that was awarded", () => {
    expect(penalty(booth(), "balk")[0].text).toBe("That's a balk.");
    expect(penalty(booth(), "automaticBall")[0].text).toBe("Automatic ball.");
    expect(penalty(booth(), "automaticStrike")[0].text).toBe("Automatic strike.");
  });
});
