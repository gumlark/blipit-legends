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

type Told = ReturnType<typeof playThrough>["told"][number];
const played: Record<Answer, Told[][]> = { yes: [], skip: [], timeout: [] };
/** The decisions of as many games as it takes to see all of `wanted`, each game played once. */
const until = (answer: Answer, ...wanted: ((one: Told) => boolean)[]): Told[] => {
  const games = played[answer];
  const has = (is: (one: Told) => boolean) => games.flat().some(is);
  while (games.length < 12 && !wanted.every(has)) {
    const seed = games.length + 1;
    games.push(playThrough(seed, (seed % 2) as 0 | 1, answer).told);
  }
  expect(wanted.map(has)).toEqual(wanted.map(() => true));
  return games.flat();
};
const isIbb = ({ kind }: Told) => kind === "ibb";
const says = (words: string) => (one: Told) => one.kind === "steal" && one.text!.includes(words);

describe("what a manager decided and how it turned out", () => {
  it("tells each steal once, with what the play-by-play says", () => {
    // Both ends of the risk, and a pitch on which there was no steal to win or lose.
    const told = until("yes", says("It worked"), says("was caught"), says("hit the ball"));
    const steals = told.filter(({ kind }) => kind === "steal");
    for (const { text, lines } of steals) {
      expect(text).toMatch(/^Your call: steal\. /);
      expect(text!.includes("It worked")).toBe(lines.includes("Safe! Steal successful!"));
      expect(text!.includes("was caught")).toBe(lines.includes("Caught stealing!"));
    }
  }, 60_000);

  it("tells an intentional walk, and how the turn at bat ended without one", () => {
    const walked = until("yes", isIbb).filter(isIbb);
    for (const { text, lines } of walked) {
      expect(text).toBe("Your call: intentional walk. The batter is on first base.");
      expect(lines.join(" ")).toContain("issues an intentional walk");
    }
    const skipped = until("skip", isIbb, ({ kind }) => kind === "steal");
    const pitchedTo = skipped.filter(isIbb);
    for (const { text } of pitchedTo)
      if (!text!.endsWith("That ended the inning."))
        expect(text).not.toMatch(/The pitch was|threw to a base/);
    for (const { kind, text } of skipped)
      expect(text).toMatch(
        kind === "ibb" ? /^Your call: pitch to/ : /^Your call: no steal\. (The|It)/,
      );
  }, 60_000);

  it("says when time ran out", () => {
    const late = until("timeout", isIbb, ({ kind }) => kind === "steal");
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
