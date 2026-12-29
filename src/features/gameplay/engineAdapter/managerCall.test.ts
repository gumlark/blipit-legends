import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { answersTo } from "@test/helpers/restlessManager";

import { isSettled, resultOf } from "./managerCall";
import type { Play } from "./play";

const MANAGES = { managerMode: true };
const FOLLOWED = ["steal", "ibb"];

type Answer = "yes" | "skip" | "timeout";

/** Plays a whole game giving one answer, and collects each followed decision with its result. */
const playThrough = (seed: number, side: 0 | 1, answer: Answer) => {
  const game = startEngineGame(seed);
  const told: { kind: string; text: string | undefined; lines: string[] }[] = [];
  let asked: { kind: string; from: number } | null = null;
  let last: State["managerCallResult"];
  for (let i = 0; i < 2000 && !game.view().gameOver; i++) {
    const { pendingDecision, managerCallResult } = game.pitch({ ...MANAGES, managedTeam: side });
    if (managerCallResult !== last) {
      if (!asked) throw new Error(`A result without a decision: ${managerCallResult?.text}`);
      told.push({
        kind: asked.kind,
        text: managerCallResult?.text,
        lines: [...game.log.slice(asked.from)],
      });
      asked = null;
      last = managerCallResult;
    }
    if (!pendingDecision) continue;
    const from = game.log.length;
    const followed = FOLLOWED.includes(pendingDecision.kind);
    if (followed) {
      expect(asked).toBeNull();
      asked = { kind: pendingDecision.kind, from };
    }
    const reply =
      answer === "yes"
        ? answersTo(pendingDecision)[0]
        : { type: "skip_decision", ...(answer === "timeout" && { payload: { timedOut: true } }) };
    const after = game.send(reply);
    // An order is no outcome: the answer alone says nothing yet, unless the play came with it.
    if (after.managerCallResult !== last) {
      if (!asked) throw new Error("A result without a decision");
      told.push({
        kind: asked.kind,
        text: after.managerCallResult?.text,
        lines: [...game.log.slice(from)],
      });
      asked = null;
      last = after.managerCallResult;
    }
  }
  return { told };
};

const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const played: Partial<Record<Answer, ReturnType<typeof playThrough>["told"]>> = {};
/** Every decision of a dozen games. They take a while, so each set is played once. */
const all = (answer: Answer) =>
  (played[answer] ??= SEEDS.flatMap((seed) => playThrough(seed, (seed % 2) as 0 | 1, answer).told));

describe("what a manager decided and how it turned out", () => {
  it("tells each steal once, with what the play-by-play says", () => {
    const steals = all("yes").filter(({ kind }) => kind === "steal");
    const endings = new Set<string>();
    for (const { text, lines } of steals) {
      expect(text).toMatch(/^Your call: steal\. /);
      endings.add(text!);
      expect(text!.includes("It worked")).toBe(lines.includes("Safe! Steal successful!"));
      expect(text!.includes("was caught")).toBe(lines.includes("Caught stealing!"));
    }
    // Both ends of the risk came up, and a pitch on which there was no steal to win or lose.
    expect([...endings].some((text) => text.includes("It worked"))).toBe(true);
    expect([...endings].some((text) => text.includes("was caught"))).toBe(true);
    expect([...endings].some((text) => text.includes("hit the ball"))).toBe(true);
  }, 60_000);

  it("tells an intentional walk, and how the turn at bat ended without one", () => {
    const walked = all("yes").filter(({ kind }) => kind === "ibb");
    expect(walked.length).toBeGreaterThan(0);
    for (const { text, lines } of walked) {
      expect(text).toBe("Your call: intentional walk. The batter is on first base.");
      expect(lines.join(" ")).toContain("issues an intentional walk");
    }
    const pitchedTo = all("skip").filter(({ kind }) => kind === "ibb");
    expect(pitchedTo.length).toBeGreaterThan(0);
    for (const { text } of pitchedTo)
      if (!text!.endsWith("That ended the inning."))
        expect(text).not.toMatch(/The pitch was|threw to a base/);
    for (const { kind, text } of all("skip"))
      expect(text).toMatch(
        kind === "ibb" ? /^Your call: pitch to/ : /^Your call: no steal\. (The|It)/,
      );
  }, 60_000);

  it("says when time ran out", () => {
    const late = all("timeout");
    expect(late.length).toBeGreaterThan(0);
    for (const { text } of late) expect(text).toMatch(/^Time ran out, so /);
  }, 60_000);

  it("says nothing to somebody who only watches", () => {
    const game = startEngineGame(3);
    for (let i = 0; i < 2000 && !game.view().gameOver; i++) game.pitch();
    expect(game.view().managerCall).toBeUndefined();
    expect(game.view().managerCallResult).toBeUndefined();
  }, 60_000);

  it("drops a steal whose runner is replaced before the attempt", () => {
    let replaced = 0;
    for (let seed = 1; seed <= 30 && replaced < 2; seed++) {
      const game = startEngineGame(seed);
      const choices = { ...MANAGES, managedTeam: 0 as const };
      for (let i = 0; i < 400 && !game.view().gameOver; i++) {
        const { pendingDecision } = game.pitch(choices);
        if (!pendingDecision) continue;
        const after = game.send(
          pendingDecision.kind === "steal"
            ? answersTo(pendingDecision)[0]
            : { type: "skip_decision" },
        );
        if (pendingDecision.kind !== "steal" || !after.managerCall) continue;
        // A foul or a throw to first: the sign is still on, and somebody else comes in to run.
        const runnerId = after.baseRunnerIds[pendingDecision.base]!;
        const swapped = game.send({
          type: "make_substitution",
          payload: {
            teamIdx: 0,
            kind: "batter",
            lineupIdx: after.lineupOrder[0].indexOf(runnerId),
            benchPlayerId: "A-bench1",
            runnerId,
            strategy: "balanced",
          },
        });
        expect(swapped.baseRunnerIds).toContain("A-bench1");
        expect(swapped.managerCall).toBeUndefined();
        const next = game.pitch({ ...choices, managerMode: false });
        expect(next.managerCallResult).toEqual(after.managerCallResult);
        replaced++;
        break;
      }
    }
    expect(replaced).toBe(2);
  }, 60_000);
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
