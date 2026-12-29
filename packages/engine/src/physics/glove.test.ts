import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import { diceFor } from "../random";
import { ballAt, thrownPath, TICKS } from "./ball";
import type { BatPhysics } from "./batPhysics";
import { gloveContact, receiveThrow } from "./glove";
import { dot } from "./impact";
let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadPhysics();
});
const still = { x: 0, y: 0, z: 0 };
const fast = { ...still, z: 34 };
const receiver = {
  id: "first",
  spot: "1B",
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  speed: 7,
  arm: 32,
  busyUntil: 0,
  ran: 0,
  lunge: null,
} as const;
describe("receiving a throw with the game's Rapier sweep", () => {
  it("holds a central throw and leaves a ball outside the web untouched", () => {
    expect(gloveContact(physics, fast, still, 0, 0).kind).toBe("held");
    expect(gloveContact(physics, fast, still, 0.13, 0).kind).toBe("missed");
    expect(gloveContact(physics, fast, still, 0, 0.18).kind).toBe("missed");
  });
  it("changes the direction of glancing blows on either edge and the fingertips", () => {
    const graze = (across: number, high: number) => {
      const impact = gloveContact(physics, fast, still, across, high);
      if (impact.kind !== "deflected") throw Error("expected deflection");
      expect(dot(impact.exit, impact.exit)).toBeLessThan(dot(fast, fast));
      return impact.exit;
    };
    expect(graze(0.107, 0).x).toBeLessThan(0);
    expect(graze(-0.107, 0).x).toBeGreaterThan(0);
    expect(graze(0, 0.15).y).toBeLessThan(0);
    expect(graze(0, -0.15).y).toBeGreaterThan(0);
  });
  it("distinguishes an incoming rocket from a toss into the same part of the pocket", () => {
    expect(gloveContact(physics, { ...fast, z: 40 }, still, 0.08, 0).kind).toBe("deflected");
    expect(gloveContact(physics, { ...fast, z: 20 }, still, 0.08, 0).kind).toBe("held");
  });
  it("keeps the throw above ground at the bag and records the real low bounce on a dirt throw", () => {
    const path = (height: number) => thrownPath([0, -30], [0, 0], 30, 0, 17, undefined, height);
    const clean = path(1.2),
      low = path(-0.55);
    expect(ballAt(clean, 17 + TICKS).height).toBeCloseTo(1.2, 2);
    expect(clean.lands).toBeGreaterThan(TICKS);
    expect(low.lands).toBeLessThan(TICKS);
    expect(low.arrives).toBe(TICKS);
    expect(ballAt(low, 17 + low.lands).height).toBe(0);
    expect(ballAt(low, 17 + low.lands + 2).height).toBeGreaterThan(0);
    for (const p of [low, clean])
      expect(p.points.every(([t, , ,], i) => !i || t > p.points[i - 1]![0])).toBe(true);
  });
  it("ties glove placement to the receiver, the hop and the pitch seed", () => {
    const apply = (height: number, drop: number) => {
      const path = thrownPath([0, -30], [0, 0], 30, 0, 0, undefined, height);
      return Array.from({ length: 500 }, (_, seed) =>
        receiveThrow(physics, path, TICKS, receiver, 1, drop, diceFor(seed, 1)),
      ).filter((r) => r.kind !== "held");
    };
    const skilled = apply(-0.45, 0.007),
      struggling = apply(-0.45, 0.05);
    expect(struggling).toEqual(apply(-0.45, 0.05));
    expect(struggling.length).toBeGreaterThan(skilled.length);
    expect(struggling.length).toBeGreaterThan(apply(1.2, 0.05).length);
    expect(struggling.some((r) => r.kind === "deflected" && r.path.points.length > 2)).toBe(true);
  });
});
