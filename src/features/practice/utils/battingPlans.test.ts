import "fake-indexeddb/auto";

import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { BattingRound, type Outcome } from "./battingRound";
import { buntWords } from "./words";

const FRAME = 1 / 60;
let game: PracticeGame;
beforeAll(async () => {
  game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
});

const newRound = () => {
  const outcomes: Outcome[] = [];
  const round = new BattingRound({
    game: () => game,
    choose: () => ({ kind: game.kinds[0]!, target: { x: 0, y: 0 } }),
    slower: () => 3.5,
    onSettled: (outcome) => outcomes.push(outcome),
  });
  return { round, outcomes };
};
const run = (round: BattingRound, until: () => boolean) => {
  for (let seconds = 0; !until() && seconds < 60; seconds += FRAME) round.advance(FRAME);
};
const batter = (round: BattingRound) =>
  round.picture.script.actors.find(({ role }) => role === "batter")!;
const motionAt = (round: BattingRound, time: number) =>
  batter(round).segments.findLast(({ t0 }) => t0 <= time)!.motion;
const settle = (round: BattingRound, outcomes: Outcome[]) => run(round, () => outcomes.length > 0);

describe("a plan for the pitch", () => {
  it("can be made until the ball is thrown, and a moment after for a shape already begun", () => {
    const { round } = newRound();
    expect(round.setPlan("take")).toBe(true);
    run(round, () => !round.waiting);
    expect(round.setPlan("bunt")).toBe(false);
    expect(round.setPlan("bunt", { began: true })).toBe(true);
    run(round, () => round.time > round.picture.release + 0.2);
    expect(round.setPlan("take", { began: true })).toBe(false);
    expect(round.plan).toBe("bunt");
  });

  it("is gone with the next pitch", () => {
    const { round, outcomes } = newRound();
    round.setPlan("take");
    settle(round, outcomes);
    round.next();
    expect(round.plan).toBeNull();
  });

  it("to take lets no tap swing, and tells it apart from a swing", () => {
    const { round, outcomes } = newRound();
    round.setPlan("take");
    run(round, () => round.time >= round.picture.release);
    expect(round.canSwing).toBe(false);
    expect(round.timing).toBeNull();
    expect(round.swing({ since: 0 })).toBe(false);
    settle(round, outcomes);
    expect(outcomes[0]).toMatchObject({ plan: "take", off: null });
  });

  it("to bunt squares the hitter, who takes the bat back without a tap", () => {
    const { round, outcomes } = newRound();
    const { plate } = round.picture;
    expect(motionAt(round, plate - 0.3)).not.toBe("bat_bunt");
    round.setPlan("bunt");
    expect(motionAt(round, plate - 0.3)).toBe("bat_bunt");
    expect(motionAt(round, plate)).toBe("bat_bunt_recover");
    round.setPlan(null);
    expect(motionAt(round, plate - 0.3)).not.toBe("bat_bunt");
    round.setPlan("bunt");
    settle(round, outcomes);
    expect(outcomes[0]).toMatchObject({ plan: "bunt", off: null, buntOff: null, touched: false });
    expect(buntWords(outcomes[0]!)).toMatch(/^You pulled the bat back\./);
  });

  it("to bunt gets the bunt down for a tap as the ball gets there", () => {
    const { round, outcomes } = newRound();
    const came: string[] = [];
    for (let pitch = 0; pitch < 8; pitch++) {
      round.setPlan("bunt");
      const { plate } = round.picture;
      run(round, () => round.time >= plate - 0.03);
      expect(round.swing({ since: 0 })).toBe(true);
      expect(round.swing({ since: 0 })).toBe(false);
      const settled = outcomes.length;
      run(round, () => outcomes.length > settled);
      const outcome = outcomes.at(-1)!;
      expect(outcome.event.recorded!.swing.swing).toBe("bunt");
      came.push(buntWords(outcome));
      // Nobody jumps: whatever comes of it, the hitter is where he was a moment before.
      const before = sampleRoot(batter(round), round.time).at;
      round.advance(FRAME);
      const after = sampleRoot(batter(round), round.time).at;
      expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(0.1);
      round.next();
    }
    expect(came).toContain("Bunt is down");
    for (const words of came)
      expect(["Bunt is down", "Bunted foul", "Missed the bunt"]).toContain(words);
  });

  it("to bunt misses for a tap far too early", () => {
    const { round, outcomes } = newRound();
    round.setPlan("bunt");
    run(round, () => round.time >= round.picture.release + 0.01);
    expect(round.swing({ since: 0 })).toBe(true);
    settle(round, outcomes);
    expect(outcomes[0]).toMatchObject({ touched: false });
    expect(buntWords(outcomes[0]!)).toBe("Too early to bunt");
  });

  it("to protect swings the shorter swing", () => {
    const answered = vi.fn<(options?: { protect?: boolean }) => void>();
    const players: PracticeGame = {
      ...game,
      pitch: (number, call) => {
        const pitch = game.pitch(number, call);
        return {
          ...pitch,
          answer: (swing, options) => {
            if (swing.swing === true) answered(options);
            return pitch.answer(swing, options);
          },
        };
      },
    };
    const round = new BattingRound({
      game: () => players,
      choose: () => ({ kind: game.kinds[0]!, target: { x: 0, y: 0 } }),
      slower: () => 3.5,
      onSettled: () => {},
    });
    round.setPlan("protect");
    run(round, () => round.time >= round.picture.plate - 0.05);
    round.swing({ since: 0 });
    run(round, () => !round.isSwinging);
    expect(answered).toHaveBeenLastCalledWith({ protect: true });
  });
});
