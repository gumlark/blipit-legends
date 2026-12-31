import "fake-indexeddb/auto";

import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { BattingRound } from "./battingRound";
import { LOFT } from "./words";

vi.setConfig({ testTimeout: 120_000 });

type Flight = Extract<BallSegment, { kind: "flight" }>;

const flights = (ball: BallSegment[]) => ball.filter((s): s is Flight => s.kind === "flight");

/** How fast it still rolls at the end. Each stretch only has its average speed, which is that of its middle. */
const endsAt = (ball: BallSegment[]) => {
  const [before, last] = flights(ball)
    .slice(-2)
    .map(({ from, to, t0, t1 }) => ({
      speed: Math.hypot(to[0] - from[0], to[2] - from[2]) / (t1 - t0),
      lasts: t1 - t0,
    }));
  const slows = (before!.speed - last!.speed) / ((before!.lasts + last!.lasts) / 2);
  return last!.speed - (slows * last!.lasts) / 2;
};

it("no foul in practice stops dead on the field or hangs in the air", async () => {
  const game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
  const round = new BattingRound({
    game: () => game,
    choose: (n) => ({
      kind: game.kinds[n % game.kinds.length]!,
      target: { x: (((n * 7) % 5) - 2) * 0.08, y: (((n * 3) % 5) - 2) * 0.1 },
    }),
    slower: () => 1,
    onSettled: () => {},
  });
  const lofts = Object.values(LOFT);
  let fouls = 0;
  for (let n = 0; n < 60 && fouls < 4; n++) {
    const off = (((n * 5) % 9) - 4) * 0.008 - 0.05;
    while (round.canSwing || round.waiting) {
      if (round.time + 1 / 60 >= round.picture.plate + off)
        round.swing({ since: 0, loft: lofts[n % lofts.length]! });
      round.advance(1 / 60);
    }
    while (!round.isOver) round.advance(1 / 60);
    const { script, stop } = round.picture;
    const last = flights(script.ball).at(-1)!;
    const [x, y, z] = last.to;
    // In the seats somebody has it, and a net stops it.
    if (round.hitAt !== null && !stop && Math.abs(x) > -z && distanceToWall(x, z) > 0) {
      fouls++;
      expect(y, `hit ${n}`).toBeLessThan(0.1);
      expect(endsAt(script.ball), `hit ${n}`).toBeLessThan(0.5);
    }
    round.next();
  }
  expect(fouls).toBe(4);
});
