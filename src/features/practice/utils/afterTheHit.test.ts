import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import type { Outcome } from "./battingRound";
import { intoTheNet } from "./intoTheNet";
import { coneSpot, landingOf } from "./landing";
import { boardOf, NOTHING, withResult, withSwing } from "./tally";

type Place = readonly [number, number, number];
const flight = (t0: number, from: Place, to: Place, continuation = false): BallSegment => ({
  ...{ t0, t1: t0 + 1, kind: "flight", from, to, accel: [0, 0, 0] },
  ...(continuation && { continuation }),
});
const scriptOf = (...ball: BallSegment[]) => ({ ball, duration: 10 }) as unknown as PlayScript;
const HOME: Place = [0, 1, 0];

describe("where a ball comes down", () => {
  it("is where it first touches the ground, in whole feet from home plate", () => {
    const script = scriptOf(
      flight(0, HOME, [0, 20, -40]),
      flight(1, [0, 20, -40], [0, 0.04, -80], true),
      flight(2, [0, 0.04, -80], [0, 0.04, -90]),
    );
    const landing = landingOf(script, 0)!;
    expect(landing).toMatchObject({ t: 2, feet: 262 });
    expect(coneSpot(landing)).toEqual([0, expect.any(Number), -80]);
  });

  it("waits for a ball that bounces off the wall, and leaves no cone in the seats", () => {
    const offTheWall = scriptOf(
      flight(0, HOME, [0, 2, -120]),
      flight(1, [0, 2, -120], [0, 0.04, -112]),
      flight(2, [0, 0.04, -112], [0, 0.04, -110]),
    );
    expect(landingOf(offTheWall, 0)).toMatchObject({ t: 2, at: [0, 0.04, -112] });
    const seats: BallSegment = { t0: 1, t1: 5, kind: "dead", at: [0, 8, -130] };
    const homer = landingOf(scriptOf(flight(0, HOME, [0, 8, -130]), seats), 0)!;
    expect(homer.feet).toBe(427);
    expect(coneSpot(homer)).toBeNull();
  });

  it("leaves no cone that would hide the next pitch, and one everywhere else", () => {
    const cone = (x: number, z: number) => coneSpot({ t: 1, at: [x, 0.04, z], feet: 5 });
    // In front of the ball or behind it as the hitter sees it, all the way from the mound.
    for (const z of [-14, -8, -3, -1, 0, 1.5]) expect(cone(0, z), `${z} m`).toBeNull();
    expect(cone(-0.4, -1)).toBeNull();
    // Beside the way of the ball, or past the pitcher.
    for (const [x, z] of [
      [4, -3],
      [-4, -3],
      [0, -25],
      [0, -40],
    ] as const)
      expect(cone(x, z), `${x}, ${z}`).not.toBeNull();
  });
});

describe("the nets", () => {
  it("stop a ball that flies back, and leave one alone that goes over the infield", () => {
    const back = intoTheNet(scriptOf(flight(0, [0, 1, 0], [0, 2, 30])), { after: 0, arm: "R" });
    expect(back.stop?.by).toBe("cage");
    expect(back.ball.at(-1)).toMatchObject({ kind: "dead" });
    const away = scriptOf(flight(0, [0, 1, 0], [40, 12, -60]));
    expect(intoTheNet(away, { after: 0, arm: "R" })).toEqual({ ball: away.ball, stop: null });
  });
});

describe("the big screen", () => {
  const outcome = (event: object, more: object = {}) =>
    ({ event: { result: null, ...event }, stopped: null, touched: true, ...more }) as Outcome & {
      event: PitchEvent;
    };

  it("keeps the longest hit and says nothing before the ball is down", () => {
    const homer = outcome({
      ...{ outcome: "in_play", result: "homerun" },
      recorded: { launch: { speed: 45, angle: 28 } },
    });
    const away = withSwing(NOTHING, homer);
    expect(boardOf(away).big.value).toBe("Watch it");
    const down = withResult(away, homer, { t: 4, at: [0, 8, -130], feet: 427 });
    expect(boardOf(down)).toMatchObject({
      big: { label: "Last swing", value: "427 ft" },
      small: "101 mph off the bat",
    });
    const missed = outcome({ outcome: "foul" });
    const after = withResult(withSwing(down, missed), missed, null);
    expect(boardOf(after).big.value).toBe("Foul ball");
    expect(boardOf(after).totals.map(({ value }) => value)).toEqual(["2", "2", "1", "427 ft"]);
    // A foul can go farther, but isn't the farthest hit.
    const far = withResult(down, missed, { t: 4, at: [90, 8, -100], feet: 441 });
    expect(far.longest).toBe(427);
  });
});
