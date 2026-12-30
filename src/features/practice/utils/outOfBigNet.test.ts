import "fake-indexeddb/auto";

import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { Quat } from "@blipit/scene3d/motion/types";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { sampleBall, sampleSpareBall } from "@blipit/scene3d/timeline/sampling";
import type { BigNetTouch } from "@blipit/scene3d/timeline/types";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { BattingRound } from "./battingRound";
import { netBehind, outOfBigNet } from "./outOfBigNet";

const FRAME = 1 / 60;
const apart = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((v, i) => v - b[i]!));

/** Down the net, onto the grass, and a little toward the field until it lies still. */
const falls = (since: number): Vec3 => {
  const y = Math.max(0.0368, 3 - 1.5 * since ** 2);
  const rolls = Math.min(2, Math.max(0, since - 1.4));
  return [4, y, 18 - rolls * (1 - rolls / 4)];
};
/** Half a radian a second round the way it rolls, until it lies still. */
const turns = (since: number): { turn: Quat; spin: Vec3 } => {
  const half = Math.min(3.4, since) / 4;
  return {
    turn: [-Math.sin(half), 0, 0, Math.cos(half)],
    spin: since < 3.4 ? [-0.5, 0, 0] : [0, 0, 0],
  };
};
const touch = (t: number): BigNetTouch => ({ t, at: [4, 3, 18.5], way: [0, 0, 1], speed: 30, until: t + 2, falls, turns }); // prettier-ignore

describe("the big net in batting practice", () => {
  it("has nothing to do with a ball that the cage has stopped", () => {
    const script = { inNet: touch(3) } as PlayScript;
    expect(netBehind(script, true)).toBeNull();
    expect(netBehind({ inNet: null } as PlayScript, false)).toBeNull();
    const net = netBehind(script, false);
    expect(net).toMatchObject({ t: 3, speed: 30 });
    // Nobody plays with another ball meanwhile.
    expect(net).not.toHaveProperty("until");
  });

  it("writes down how it lets a ball fall, until that lies still", () => {
    const script = {
      ball: [
        { t0: 2, t1: 3.2, kind: "flight", from: [0, 1, 0], to: [4, 3, 19], accel: [0, 0, 0] },
        { t0: 3.2, t1: 60, kind: "dead", at: [4, 3, 19] },
      ],
      inNet: netBehind({ inNet: touch(3) } as PlayScript, false),
    } as unknown as PlayScript;
    const written = outOfBigNet(script);
    expect(written.inNet).toBeNull();
    for (let t = 3.01; t < 9; t += 0.037) {
      expect(apart(sampleBall(written, t)!, falls(t - 3)), `${t}`).toBeLessThan(0.003);
      const { turn } = sampleBallTurn(written, written.ball, t);
      expect(apart(turn, sampleBallTurn(script, script.ball, t).turn), `${t}`).toBeLessThan(0.01);
    }
    const end = written.ball.at(-1)!;
    expect(end.kind).toBe("dead");
    expect(end.t0).toBeCloseTo(6.4, 1);
  });

  it("leaves the ball where it is when the next pitch begins", async () => {
    const game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
    const round = new BattingRound({
      game: () => game,
      choose: () => ({ kind: game.kinds[0]!, target: { x: 0, y: 0 } }),
      slower: () => 1,
      onSettled: () => {},
    });
    // As if this pitch had been fouled back into the net, and somebody tapped soon after.
    while (!round.isOver) round.advance(FRAME);
    const met = round.time - 0.7;
    const { script } = round.picture;
    script.ball = script.ball.filter(({ t0 }) => t0 < met);
    script.inNet = netBehind({ inNet: touch(met) } as PlayScript, false);
    const was = sampleBall(script, round.time)!;
    expect(was).toEqual(falls(round.time - met));
    round.next();
    const begins = round.time;
    const n = round.picture.script.spareBalls.length - 1;
    for (; round.time < round.picture.release; round.advance(FRAME)) {
      const now = round.time;
      const next = round.picture.script;
      const at = now < round.takes ? sampleBall(next, now)! : sampleSpareBall(next, n, now)!;
      expect(apart(at, falls(0.7 + now - begins)), `${now - begins}`).toBeLessThan(0.02);
    }
  });
});
