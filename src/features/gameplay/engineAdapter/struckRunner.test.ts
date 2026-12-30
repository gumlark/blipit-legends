import type { GameEvent } from "@blipit/engine";
import { ballAt, type BatPhysics, offRunner, type Ran, thrownPath } from "@blipit/engine";
import { playGame, testSetup } from "@blipit/engine/testing";
import { beforeAll, describe, expect, it } from "vitest";

import { loadGamePhysics } from "./physics";

const FIRST = [19.4, -19.4] as const;
const SHORTSTOP = [-10, -34] as const;

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadGamePhysics();
});

describe("a throw and a runner in its way", () => {
  /** He runs from first toward second, `beside` metres out of the line of the throw. */
  const meet = (beside: number, by: BatPhysics | undefined = physics) => {
    const path = thrownPath(SHORTSTOP, FIRST, 36, 0, 0, { physics, targetHeight: 1.2 });
    const tick = 30;
    const at = ballAt(path, tick);
    const from = [at.x + 0.05 + beside, at.z + 0.05 - beside] as const;
    const runner: Ran = { id: "R", from, to: [from[0] - 0.1, from[1] - 0.1] };
    return { path, tick, off: offRunner(by, path, tick, runner) };
  };

  it("bounces off him, slower, from where it was", () => {
    const { path, tick, off } = meet(0);
    expect(off!.startTick).toBe(tick - 1);
    expect(off!.strikes![0]!.id).toBe("R");
    const [before, start] = [ballAt(path, tick - 1), ballAt(off!, tick - 1)];
    expect(Math.hypot(start.x - before.x, start.z - before.z)).toBeLessThan(0.02);
    expect(Math.abs(start.height - before.height)).toBeLessThan(0.02);
    const [a, b] = [ballAt(off!, tick + 5), ballAt(off!, tick + 6)];
    expect(Math.hypot(b.x - a.x, b.height - a.height, b.z - a.z) * 50).toBeLessThan(25);
  });

  it("goes on when it misses him, and without Rapier", () => {
    expect(meet(1.5).off).toBeNull();
    expect(meet(0, {} as BatPhysics).off).toBeNull();
  });
});

describe("in a whole game", () => {
  it("leaves the ball live: somebody picks it up, and nobody is out for it", () => {
    // About one game in thirty has it. A change in the engine moves it to other games.
    let events: GameEvent[] = [];
    const struck = () => events.findIndex((e) => e.type === "struck");
    for (const seed of [2, 114, 118]) {
      events = [];
      playGame(testSetup(seed), { physics, observe: (news) => events.push(...news) });
      if (struck() > 0) break;
    }
    const at = struck();
    expect(at).toBeGreaterThan(0);
    const next = events
      .slice(at + 1)
      .find((e) => ["fielded", "out", "ballOver", "misplayed", "playOver"].includes(e.type));
    expect(next!.type).toBe("fielded");
  });
});
