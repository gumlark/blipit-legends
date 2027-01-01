import { expect, it } from "vitest";

import { curve, goal, grade, release, request } from "./drawPitch";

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
  expect(request({ aim, quality: 100, number: 1 })).toEqual(aim);
  expect(request({ aim, quality: 0, number: 1 })).not.toEqual(aim);
});
