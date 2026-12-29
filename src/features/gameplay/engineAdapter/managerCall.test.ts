import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { answersTo } from "@test/helpers/restlessManager";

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

  it("tells an intentional walk, and the pitch that came instead of one", () => {
    const walked = all("yes").filter(({ kind }) => kind === "ibb");
    expect(walked.length).toBeGreaterThan(0);
    for (const { text, lines } of walked) {
      expect(text).toBe("Your call: intentional walk. The batter is on first base.");
      expect(lines.join(" ")).toContain("issues an intentional walk");
    }
    for (const { kind, text } of all("skip"))
      expect(text).toMatch(kind === "ibb" ? /^Your call: pitch to/ : /^Your call: no steal\. The/);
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
});
