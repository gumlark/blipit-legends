import "fake-indexeddb/auto";

import { LEFT_LYING } from "@blipit/scene3d/field/ballBasket";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { soilOf } from "@blipit/scene3d/renderer/scene/ballSoil";
import { freedomOf } from "@blipit/scene3d/renderer/scene/BallView";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { sampleBall, sampleSpareBall } from "@blipit/scene3d/timeline/sampling";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { BattingRound } from "./battingRound";
import { LOFT } from "./words";

// Many pitches one after another, which takes a while on a busy machine.
vi.setConfig({ testTimeout: 120_000 });

const FRAME = 1 / 60;
const LOFTS = Object.values(LOFT);
let game: PracticeGame;
beforeAll(async () => {
  game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
});

const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Metres a second that a ball loses or gains in one picture, at most, unless it hits something. */
const STEADY = 1.5;

const roundOf = (onShown?: ConstructorParameters<typeof BattingRound>[0]["onShown"]) =>
  new BattingRound({
    game: () => game,
    choose: (n) => ({
      kind: game.kinds[n % game.kinds.length]!,
      target: { x: (((n * 7) % 5) - 2) * 0.08, y: (((n * 3) % 5) - 2) * 0.1 },
    }),
    slower: () => 1,
    onSettled: () => {},
    onShown,
  });

/** Swings at the pitch, a little early or late, and stays until the next one is due. */
const playOut = (round: BattingRound, n: number, each = () => {}) => {
  const off = (((n * 5) % 9) - 4) * 0.008 - 0.05;
  while (!round.isOver) {
    if (round.time + FRAME >= round.picture.plate + off)
      round.swing({ since: 0, loft: LOFTS[n % LOFTS.length]! });
    round.advance(FRAME);
    each();
  }
};

/** The ball that was hit last, as it is drawn: the game ball, or a spare one from `takes` on. */
const lastBall = (round: BattingRound) => {
  const { script } = round.picture;
  const n = script.spareBalls.length - 1;
  const { time } = round;
  if (time < round.takes)
    return { at: sampleBall(script, time)!, ball: script.ball, other: sampleSpareBall(script, n, time) }; // prettier-ignore
  return { at: sampleSpareBall(script, n, time)!, ball: script.spareBalls[n]!, other: null };
};

describe("a ball that was hit in practice", () => {
  it("flies and rolls on after the next pitch has begun, until it lies still", () => {
    const round = roundOf();
    let moved = 0;
    let hits = 0;
    let dirty = 0;
    for (let n = 0; n < 60; n++) {
      let was: Vec3 | null = null;
      let speed = 0;
      playOut(round, n, () => {
        const is = sampleBall(round.picture.script, round.time)!;
        speed = was ? apart(is, was) / FRAME : 0;
        was = is;
      });
      const isHit = round.hitAt !== null;
      let at = was!;
      const turn = sampleBallTurn(round.picture.script, round.picture.script.ball, round.time).turn;
      const soil = soilOf(round.picture.script.ball, round.time);
      round.next();
      if (!isHit) continue;
      if (soil > 0) dirty++;
      expect(soilOf(round.picture.script.ball, round.time), `hit ${n}`).toBeCloseTo(soil, 5);
      hits++;
      if (speed > 3) moved++;
      const first = lastBall(round);
      expect(apart(first.at, at), `hit ${n} jumps`).toBeLessThan(0.01);
      const { turn: now } = sampleBallTurn(round.picture.script, first.ball, round.time);
      now.forEach((v, i) => expect(v).toBeCloseTo(turn[i]!, 3));
      while (round.time < round.picture.release) {
        const before = round.time;
        round.advance(FRAME);
        const { at: is, ball, other } = lastBall(round);
        const goes = apart(is, at) / (round.time - before);
        const what = `hit ${n} at ${round.time.toFixed(2)}: ${speed.toFixed(1)} then ${goes.toFixed(1)}`; // prettier-ignore
        // Not seen twice, and as large as before when the pitcher takes the next one.
        if (other) expect(apart(other, is), what).toBeGreaterThan(0.01);
        // The last metres of a foul up into its seat are the quickest.
        expect(goes, what).toBeLessThan(70);
        if (at[1] - groundHeight(at[0], at[2]) < 0.05 && is[1] === at[1])
          expect(speed - goes, what).toBeLessThan(speed > STEADY ? 6 : STEADY);
        expect(freedomOf({ ball }, round.time, is), what).toBeGreaterThan(0);
        [at, speed] = [is, goes];
      }
      // It keeps its dirt, and the pitcher throws a clean one.
      const { ball } = lastBall(round);
      expect(soilOf(ball, round.time), `hit ${n}`).toBeGreaterThanOrEqual(soil - 1e-6);
      expect(soilOf(round.picture.script.ball, round.picture.release)).toBe(0);
    }
    expect(dirty).toBeGreaterThan(3);
    expect(hits).toBeGreaterThan(10);
    // Fouls in the air and balls on the ground stood still there before.
    expect(moved).toBeGreaterThan(0);
  });

  it("is watched until it lies still, if that isn't long", () => {
    let landed: number | null = null;
    const round = roundOf((_, landing) => (landed = landing?.t ?? null));
    let rolled = 0;
    for (let n = 0; n < 60; n++) {
      landed = null;
      let seen: Vec3[] = [];
      playOut(round, n, () => {
        seen = [...seen.slice(-1), sampleBall(round.picture.script, round.time)!];
      });
      const { ball } = round.picture.script;
      const isShort = landed !== null && ball.at(-1)!.t0 < landed + 4;
      if (isShort) {
        rolled++;
        expect(apart(seen[0]!, seen[1]!) / FRAME, `hit ${n}`).toBeLessThan(0.5);
      }
      round.next();
    }
    expect(rolled).toBeGreaterThan(0);
  });

  it("stays on the field while the next ones come, and only the oldest go", () => {
    const round = roundOf();
    const lay: Vec3[] = [];
    for (let n = 0; n < LEFT_LYING + 4; n++) {
      playOut(round, n);
      round.next();
      while (round.waiting) round.advance(FRAME);
      const { script } = round.picture;
      const now = script.spareBalls.map((_, i) => sampleSpareBall(script, i, round.time + 60)!);
      expect(now).toHaveLength(Math.min(n + 1, LEFT_LYING));
      const kept = now.slice(0, -1);
      kept.forEach((at, i) =>
        expect(apart(at, lay[lay.length - kept.length + i]!)).toBeLessThan(0.01),
      );
      lay.push(now.at(-1)!);
    }
  });
});
