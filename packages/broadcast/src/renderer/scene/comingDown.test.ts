import { handsNear } from "@blipit/scene3d/renderer/ballpark/stands";
import { comingDown, outOfSight, spareBallSeen } from "@blipit/scene3d/renderer/scene/comingDown";
import { flight as fly } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { handPitch, handState } from "../../testing/handPlays.testHelper";
import { buildPlayScript } from "../../timeline/buildScript";
import type { PlayScript } from "../../timeline/playScript";

const flight = { t0: 1, t1: 4, kind: "flight", from: [0, 1, 0], to: [40, 3, -12], accel: [0, -9.8, 0] } as unknown as BallSegment; // prettier-ignore
const dead: BallSegment = { t0: 4, t1: 4.1, kind: "dead", at: [40, 3, -12] };
type Ball = Pick<PlayScript, "ball" | "revealAt">;

describe("a ball coming down out of play", () => {
  it("counts down to where it lands, and to nothing else", () => {
    const gone: Ball = { revealAt: 1.5, ball: [flight, dead] };
    expect(comingDown(gone, 0.5)).toBeNull();
    expect(comingDown(gone, 2)).toEqual({ at: [40, 3, -12], seconds: 2 });
    expect(comingDown(gone, 4.05)).toBeNull();
    const caught: Ball = {
      revealAt: 1.5,
      ball: [flight, { t0: 4, t1: 9, kind: "held", by: "LF", hand: "glove" }],
    };
    expect(comingDown(caught, 2)).toBeNull();
  });

  it("can react at an exact seat landing revealed only when a recorded foul is dead", () => {
    const at = handsNear(44, -14)!;
    const foul: Ball = {
      revealAt: 4,
      ball: [
        fly(1, 3, [0, 1, 0], [30, 8, -9]),
        { ...fly(3, 4, [30, 8, -9], at), continuation: true },
        { ...dead, at },
      ],
    };
    expect(comingDown(foul, 3.999)).toBeNull();
    expect(comingDown(foul, 4)).toEqual({ at, seconds: 0 });
    expect(comingDown(foul, 4.08)).toEqual({ at, seconds: 0 });
    expect(comingDown(foul, 5)).toBeNull();
    expect(comingDown({ ...foul, revealAt: 5 }, 5)).toBeNull();
    expect(
      comingDown(
        { ball: [fly(1, 4, [0, 1, 0], [0, 4, 10]), { ...dead, at: [0, 4, 10] }], revealAt: 4 },
        4,
      ),
    ).toBeNull();
  });

  it("counts down to the seats before a cosmetic drop, never to the underground endpoint", () => {
    const at = handsNear(44, -14)!;
    const drop = fly(4, 4.55, at, [46, -1.5, -16]);
    const homer: Ball = {
      revealAt: 2,
      ball: [fly(1, 4, [0, 1, 0], at), drop, { t0: 4.55, t1: 5, kind: "dead", at: drop.to }],
    };
    expect(comingDown(homer, 1.99)).toBeNull();
    expect(comingDown(homer, 3)).toEqual({ at, seconds: 1 });
    expect(comingDown(homer, 4.2)).toBeNull();
    expect(
      comingDown(
        {
          ...homer,
          ball: [
            fly(1, 4, [0, 1, 0], [0, 4, -130]),
            { ...drop, from: [0, 4, -130] },
            homer.ball[2]!,
          ],
        },
        3,
      ),
    ).toBeNull();
  });

  it("is gone from view once it is among the fans, but not on the grass", () => {
    expect(outOfSight({ ball: [flight, dead] }, 3.9)).toBe(false);
    expect(outOfSight({ ball: [flight, dead] }, 30)).toBe(true);
    expect(outOfSight({ ball: [flight, { ...dead, at: [18, 0.04, -5] }] }, 30)).toBe(false);
  });

  it("stays gone when practice goes on to the next ball, and one on the grass stays", () => {
    const seat = { ...dead, t1: 99 };
    const grass = { ...seat, at: [18, 0.04, -5] as const };
    const script = { spareBalls: [[flight, seat], [flight, grass], []] } as unknown as PlayScript;
    expect(spareBallSeen(script, 0, 3.9)).not.toBeNull();
    expect(spareBallSeen(script, 0, 30)).toBeNull();
    expect(spareBallSeen(script, 1, 30)).toEqual(grass.at);
    expect(spareBallSeen(script, 2, 30)).toBeNull();
  });

  const firstHint = (script: PlayScript): number | null => {
    for (let t = 0; t < script.duration; t += 0.05) if (comingDown(script, t)) return t;
    return null;
  };

  it.each([
    ["a home run", { result: "homerun", before: handState({ pitchKey: 9 }) }],
    ["a home run by a left-hander", { result: "homerun", before: handState({ pitchKey: 2, batterIndex: [2, 0] }) }], // prettier-ignore
    ["a foul into the seats", { outcome: "foul", before: handState({ pitchKey: 8 }) }],
  ] as const)("gives fans no hint of %s before everyone may know", (_, pitch) => {
    const script = buildPlayScript(handPitch(pitch), { stage: null, pacing: "realistic" });
    expect(firstHint(script)).toBeGreaterThanOrEqual(script.revealAt);
  });

  it("says nothing about a ball that a fielder gets", () => {
    const caught = handPitch({ result: "fly_out" });
    const script = buildPlayScript(caught, { stage: null, pacing: "realistic" });
    expect(firstHint(script)).toBeNull();
  });
});
