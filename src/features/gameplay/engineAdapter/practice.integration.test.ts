import "fake-indexeddb/auto";

import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { loadGamePhysics } from "./physics";
import { type PracticeGame, practiceGame } from "./practice";

const MIDDLE = { x: 0, y: 0 };
let game: PracticeGame;

beforeAll(async () => {
  game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
});

const fastball = (number: number) => game.pitch(number, { kind: game.kinds[0], target: MIDDLE });

describe("a pitch in practice", () => {
  it("is the same pitch whatever the batter does with it", () => {
    const pitch = fastball(1);
    const { arrives, spot } = pitch.flight;
    const taken = pitch.answer({ swing: false });
    const late = pitch.answer({ swing: true, at: arrives + 0.2, aim: spot });
    const hit = pitch.answer({ swing: true, at: arrives, aim: spot });

    expect(taken.outcome).toMatch(/^(ball|called_strike)$/);
    expect(late.outcome).toBe("swinging_strike");
    for (const { recorded } of [taken, late, hit]) expect(recorded?.flight).toEqual(pitch.flight);
    expect(taken.before.balls + taken.before.strikes).toBe(0);
  });

  it("is hit by most swings that are on time and on the ball, and never by the others", () => {
    const pitches = Array.from({ length: 20 }, (_, i) => fastball(i + 1));
    const touched = (off: number) =>
      pitches.filter(({ flight, answer }) => {
        const swing = { swing: true, at: flight.arrives + off, aim: flight.spot } as const;
        return ["foul", "in_play"].includes(answer(swing).outcome);
      }).length;

    expect(touched(0)).toBeGreaterThan(14);
    expect(touched(0.15)).toBe(0);
  });

  it("leaves the bat by the same blow as in a game", async () => {
    const physics = await loadGamePhysics();
    const blows: (ReturnType<NonNullable<typeof physics.strike>> | undefined)[] = [];
    const watched = practiceGame(startEngineGame().view(), 7, {
      ...physics,
      strike: (...meeting) => {
        const blow = physics.strike!(...meeting);
        blows.push(blow);
        return blow;
      },
    });
    const { flight, answer } = watched.pitch(1, { kind: watched.kinds[0], target: MIDDLE });
    const swung = answer({ swing: true, at: flight.arrives, aim: flight.spot });

    expect(["foul", "in_play"]).toContain(swung.outcome);
    expect(blows).toHaveLength(1);
    const { velocity } = blows[0]!;
    expect(swung.recorded?.launch?.speed).toBeCloseTo(Math.hypot(...Object.values(velocity)), 1);
  });

  it("can be answered by the pitcher's own choice of pitch and place", () => {
    for (const kind of game.kinds) {
      const { flight } = game.pitch(3, { kind, target: { x: 0.5, y: 0.5 } });
      expect(flight.arrives).toBeGreaterThan(0.3);
    }
    expect(game.kinds.length).toBeGreaterThan(2);
  });
});

describe("the park around batting practice", () => {
  it("stops home runs at the hill or the dark wall behind center field", () => {
    let over = 0;
    for (let number = 1; number <= 30; number++) {
      const { flight, answer } = fastball(number);
      const { x, y } = flight.spot;
      for (const [off, under] of [
        [-0.004, 0.045],
        [0, 0.06],
        [0.004, 0.045],
      ] as const) {
        const at = flight.arrives + off;
        const { recorded } = answer({ swing: true, at, aim: { x, y: y - under } });
        const { points, leaves } = recorded?.path ?? {};
        const [, right, up, z] = points?.at(-1) ?? [0, 0, 0, 1];
        if (leaves?.how !== "fence" || Math.abs(right / z) > 0.18) continue;
        over++;
        // Never down through them.
        expect(up).toBeGreaterThan(0.4);
        expect(Math.hypot(right, z)).toBeLessThan(136.2);
      }
    }
    expect(over).toBeGreaterThan(1);
  });
});
