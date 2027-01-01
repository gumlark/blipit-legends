import { expect, it } from "vitest";

import {
  actualSpot,
  curve,
  deviation,
  extendTrace,
  goal,
  grade,
  matchGesture,
  release,
  request,
  samples,
} from "./drawPitch";

it("compares the whole trace with the pitch, including the throwing hand", () => {
  const at = { x: 0, y: 0 };
  const guide = curve({ kind: "slider", left: false, at });
  const line = Array.from({ length: 21 }, (_, i) => guide(i / 20));
  expect(grade(line, guide)).toBe(100);
  expect(grade(line, curve({ kind: "slider", left: true, at }))).toBeLessThan(75);
  expect(grade([at, at], guide)).toBeLessThan(50);
  expect(grade([line[0]!, at], guide)).toBeLessThan(100);
});
it("rewards releasing at the top and penalizes early and late throws", () => {
  expect(release(900)).toBe(100);
  expect(release(100)).toBeLessThan(30);
  expect(release(1700)).toBeLessThan(30);
});
it("shrinks a hit target to a playable minimum and keeps it inside the zone", () => {
  expect(goal(1).radius).toBeLessThan(goal(0).radius);
  for (let i = 0; i < 50; i++) {
    const { x, y, radius } = goal(i);
    expect(Math.max(Math.abs(x), Math.abs(y)) + radius).toBeLessThanOrEqual(1);
    expect(radius).toBeGreaterThanOrEqual(0.22);
  }
});

it("leaves matching throws to pitcher control and adds error for a poor trace", () => {
  const aim = { x: 0.4, y: -0.3 };
  expect(request({ aim, quality: 100, off: { x: 1, y: 0 } })).toEqual(aim);
  expect(request({ aim, quality: 0, off: { x: 1, y: 0 } })).not.toEqual(aim);
});

it("uses the physical crossing at the batter’s height before mirroring", () => {
  const spot = { x: 0.2, y: -0.2 };
  const crossing = actualSpot({ spot, crossing: [0.2527, 1.1068, -0.2159] }, 200);
  expect(crossing.x).toBeCloseTo(-1);
  expect(crossing.y).toBeCloseTo(1);
  expect(actualSpot({ spot }, 200)).toEqual({ x: -0.2, y: -0.2 });
});

it("follows late movement on long pen traces without growing the buffer", () => {
  const guide = curve({ kind: "curveball", left: false, at: { x: 0.5, y: 0.5 } });
  let line = [guide(0)];
  for (let i = 1; i <= 4096; i++) line = extendTrace(line, guide(i / 4096));
  expect(line.length).toBeLessThanOrEqual(512);
  expect(line.at(-1)).toEqual(guide(1));
  expect(grade(line, guide)).toBeGreaterThan(98);
});

it("a straight stroke on either slider consistently misses to the shallow side", () => {
  const aim = { x: 0, y: 0 };
  const line = [{ x: 0, y: -2.7 }, aim];
  const moved = [true, false].map((left) => {
    const guide = curve({ kind: "slider", left, at: aim });
    return request({ aim, quality: grade(line, guide), off: deviation(line, guide) });
  });
  expect(moved[0]!.x).toBeGreaterThan(0);
  expect(moved[1]!.x).toBeCloseTo(-moved[0]!.x);
});

it("recognizes free drawings across both throwing arms and only matches available pitches", () => {
  const kinds = [
    "fastball",
    "sinker",
    "splitter",
    "slider",
    "cutter",
    "changeup",
    "curveball",
  ] as const;
  for (const left of [true, false])
    for (const kind of kinds) {
      const line = samples(curve({ kind, left, at: { x: 0.3, y: 0.2 } }));
      expect(matchGesture(line, kinds, left)).toBe(kind);
      expect(matchGesture(line, ["fastball"], left)).toBe("fastball");
    }
});
