import "fake-indexeddb/auto";

import { sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { BattingRound, type Outcome } from "./battingRound";

const FRAME = 1 / 60;
let game: ReturnType<typeof practiceGame>;
beforeAll(async () => {
  game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
});

const newRound = (slower = 3.5) => {
  const outcomes: Outcome[] = [];
  const round = new BattingRound({
    game,
    choose: () => ({ kind: game.kinds[0]!, target: { x: 0, y: 0 } }),
    slower: () => slower,
    onSettled: (outcome) => outcomes.push(outcome),
  });
  return { round, outcomes };
};
const run = (round: BattingRound, until: () => boolean) => {
  let seconds = 0;
  for (; !until() && seconds < 60; seconds += FRAME) round.advance(FRAME);
  return seconds;
};
/** Taps so that the bat gets to the ball `off` seconds after it does, as the batter sees it. */
const swingAt = (round: BattingRound, off = 0) => {
  const { release, plate } = round.picture;
  run(round, () => round.time >= release);
  const flight = (plate - release) * 3.5;
  for (let t = 0; t < flight - 0.05 + off; t += FRAME) round.advance(FRAME);
  return round.swing(0);
};

describe("batting practice", () => {
  it("shows the pitch slower and the rest at its own speed", () => {
    const { round } = newRound();
    const { release, plate } = round.picture;
    expect(run(round, () => round.time >= release)).toBeCloseTo(2, 0);
    expect(run(round, () => round.time >= plate)).toBeCloseTo((plate - release) * 3.5, 1);
  });

  it("takes no swing before the ball is thrown, and one swing at each pitch", () => {
    const { round } = newRound();
    expect(round.swing(0)).toBe(false);
    expect(swingAt(round)).toBe(true);
    expect(round.swing(0)).toBe(false);
  });

  it("changes nothing in the picture of what happened before the tap", () => {
    const { round } = newRound();
    const before = round.picture;
    swingAt(round);
    const { script } = round.picture;
    const now = round.time;
    for (const t of [now - 0.3, now - 0.1, now - 0.01]) {
      const [was, is] = [sampleBall(before.script, t)!, sampleBall(script, t)!];
      is.forEach((v, i) => expect(v).toBeCloseTo(was[i]!, 1));
    }
    const hands = (s: typeof script) => {
      const batter = s.actors.find(({ role }) => role === "batter")!;
      return sampleActor(batter, now - 0.005).pose.handR;
    };
    const [was, is] = [hands(before.script), hands(script)];
    expect(Math.hypot(...is.map((v, i) => v - was[i]!))).toBeLessThan(0.12);
  });

  it("says how early or late a swing was, and shows a ball let go as just that", () => {
    const { round, outcomes } = newRound();
    swingAt(round, 0.14);
    run(round, () => outcomes.length > 0);
    expect(outcomes[0]!.off).toBeCloseTo(0.04, 2);
    run(round, () => round.isOver);
    round.next();
    run(round, () => outcomes.length > 1);
    expect(outcomes[1]).toMatchObject({ off: null, touched: false });
    run(round, () => round.isOver);
  });

  it("lets somebody whose taps are off by 80 ms touch the ball half the time at first", () => {
    const { round, outcomes } = newRound();
    const N = 60;
    for (let i = 0; i < N; i++) {
      // Evenly spread shares of a bell curve, so that no chance is needed.
      const p = (i + 0.5) / N;
      const t = Math.sqrt(-2 * Math.log(Math.min(p, 1 - p)));
      const z = t - (2.30753 + 0.27061 * t) / (1 + 0.99229 * t + 0.04481 * t * t);
      swingAt(round, Math.sign(p - 0.5) * z * 0.08);
      run(round, () => round.isOver);
      round.next();
    }
    const touched = outcomes.filter((outcome) => outcome.touched).length;
    expect(touched / N).toBeGreaterThanOrEqual(0.5);
  }, 60_000);
});
