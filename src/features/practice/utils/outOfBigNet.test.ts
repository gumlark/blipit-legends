import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import { describe, expect, it } from "vitest";

import { falls, touch } from "./bigNetFall.testHelper";
import { netBehind, outOfBigNet } from "./outOfBigNet";

const apart = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((v, i) => v - b[i]!));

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
      cues: [],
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

  it("leaves a play alone in which the net let nothing fall", () => {
    const script = { cues: [], ball: [], inNet: null } as unknown as PlayScript;
    expect(outOfBigNet(script)).toBe(script);
  });

  it("lets the ball fall on by itself where the net was worked out no further", () => {
    const script = {
      cues: [],
      ball: [{ t0: 2, t1: 3, kind: "flight", from: [0, 1, 0], to: [4, 3, 18], accel: [0, 0, 0] }],
      inNet: { ...touch(3), known: () => 0.5 },
    } as unknown as PlayScript;
    const written = outOfBigNet(script);
    expect(apart(sampleBall(written, 3.4)!, falls(0.4))).toBeLessThan(0.003);
    // Down from 2.6 metres, already on its way at 1.5 metres a second.
    const down = written.ball.find((leg) => leg.kind === "flight" && leg.to[1] < 0.05)!;
    expect(down.t1).toBeCloseTo(4.09, 1);
    expect(written.ball.at(-1)!.kind).toBe("dead");
  });
});
