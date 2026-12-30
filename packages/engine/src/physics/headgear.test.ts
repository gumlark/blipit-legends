import { expect, it } from "vitest";

import { type BallNow, type FlyPast, headgearAtPitch, strikesHead } from "./headgear";

const still = { x: 0, y: 0, z: 0 };
const tip: BallNow = {
  position: { x: 0, y: 1, z: -0.5 },
  velocity: { x: 0, y: 0, z: 30 },
  spin: still,
};
const back = { x: 0, y: 1, z: -9 };
/** A flight that touches these things, one each hundredth of a second. */
const touching =
  (...ids: (string | null)[]): FlyPast =>
  (_, __, see) => {
    for (const [i, id] of ids.entries()) {
      const touch = id === null ? null : { id, kind: "anything" };
      const velocity = touch ? back : { x: 0, y: 0, z: 29 };
      if (see({ seconds: (i + 1) / 100, position: still, velocity, spin: still, touch })) return;
    }
  };

const behind = headgearAtPitch([{ who: "catcher" }, { who: "umpire" }]);

it("puts on everybody what they wear", () => {
  const everybody = headgearAtPitch([
    { who: "batter", bats: "L" },
    { who: "catcher" },
    { who: "umpire" },
    { who: "pitcher", throws: "R" },
  ]);
  expect(everybody.map(({ id }) => id)).toEqual([
    "batter:helmet",
    "batter:head",
    "catcher:mask",
    "umpire:mask",
    "pitcher:head",
  ]);
});

it("has the guard on the ear toward the pitcher", () => {
  const guard = (bats: "L" | "R") => {
    const [helmet] = headgearAtPitch([{ who: "batter", bats }]);
    // Below the ears there is only the guard.
    const low = helmet!.parts.flatMap(({ shape }) => shape.points).filter(({ y }) => y < -0.025);
    expect(low.length).toBeGreaterThan(3);
    return low.map(({ x }) => Math.sign(x));
  };
  // The left ear is along x.
  expect(new Set(guard("R"))).toEqual(new Set([1]));
  expect(new Set(guard("L"))).toEqual(new Set([-1]));
});

it("says whose it was, how fast the ball came and how it leaves", () => {
  const hit = strikesHead(touching(null, "umpire:mask", "catcher:mask"), tip, behind);
  expect(hit).toEqual({
    who: "umpire",
    kind: "mask",
    seconds: 0.02,
    speed: 29,
    after: { position: still, velocity: back, spin: still },
  });
});

it("knows the speed of a ball that strikes at once", () => {
  expect(strikesHead(touching("catcher:mask"), tip, behind)!.speed).toBe(30);
});

it("passes over whatever else the ball touches, and doesn't wait for ever", () => {
  expect(strikesHead(touching("ground", "wall"), tip, behind)).toBeNull();
  expect(strikesHead(touching(null, null, "umpire:mask"), tip, behind, 0.02)).toBeNull();
});
