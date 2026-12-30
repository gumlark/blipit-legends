import { describe, expect, it } from "vitest";

import {
  closeAround,
  closedHand,
  DIGITS,
  handBuild,
  handParts,
  jointsOf,
  MOST_PRESS,
  padForce,
} from "./hand";
import { add, dot, RADIUS } from "./impact";

const still = { x: 0, y: 0, z: 0 };
const far = (a: typeof still, b: typeof still) => Math.sqrt(dot(add(a, b, -1), add(a, b, -1)));
const right = handBuild(188);
const ball = { at: { x: -0.012, y: 0.07, z: -0.052 }, radius: RADIUS };

describe("the hand", () => {
  it("is as long as a hand of that height is", () => {
    const { middle } = jointsOf(right, closedHand(0));
    expect(right.length).toBeCloseTo(0.203, 3);
    expect(middle[3].y).toBeGreaterThan(0.13);
    expect(handBuild(170).length).toBeLessThan(right.length);
  });

  it("has the thumb of a right hand toward -x, and a left hand as its mirror image", () => {
    const pose = closeAround(right, ball);
    const [mine, other] = [jointsOf(right, pose), jointsOf(handBuild(188, true), pose)];
    expect(jointsOf(right, closedHand(0)).thumb[3].x).toBeLessThan(-0.05);
    for (const digit of DIGITS)
      expect(other[digit]).toEqual(mine[digit].map(({ x, y, z }) => ({ x: -x, y, z })));
  });

  it("bends its fingers toward the palm's side", () => {
    for (const digit of DIGITS)
      expect(jointsOf(right, closedHand(0.5))[digit][3].z).toBeLessThan(-0.02);
  });

  it("closes on a ball until fingers and thumb touch it, from both sides", () => {
    const joints = jointsOf(right, closeAround(right, ball));
    const touching = DIGITS.filter(
      (d) =>
        Math.min(...([1, 2, 3] as const).map((i) => far(joints[d][i], ball.at))) <
        RADIUS + right.digits[d].thick + 0.012,
    );
    expect(touching).toEqual(expect.arrayContaining(["thumb", "index", "middle"]));
    const side = (d: "thumb" | "middle") => joints[d][3].y - ball.at.y;
    expect(side("thumb")).toBeLessThan(side("middle"));
  });

  it("closes further on a thin handle than on a thick one", () => {
    const round = (radius: number) =>
      closeAround(right, { at: { x: 0, y: 0.05, z: -0.03 }, radius, along: { x: 1, y: 0, z: 0 } });
    expect(round(0.012).bends.middle[1]).toBeGreaterThan(round(0.02).bends.middle[1]);
  });

  it("is a palm and three parts for each digit", () => {
    expect(handParts(right, closedHand(0.4))).toHaveLength(16);
  });
});

describe("a fingertip", () => {
  const inward = { x: 0, y: 0, z: -1 };

  it("presses as firmly as asked when it is in its place", () => {
    expect(padForce({ off: still, goes: still, inward, firmness: 60 }).z).toBeCloseTo(-60);
  });

  it("pulls back to its place, against the way it is pushed", () => {
    const off = { x: 0.002, y: 0, z: 0 };
    expect(padForce({ off, goes: still, inward, firmness: 60 }).x).toBeCloseTo(-32);
    expect(
      padForce({ off: still, goes: { x: 1, y: 0, z: 0 }, inward, firmness: 0 }).x,
    ).toBeLessThan(0);
  });

  it("never gives more than a finger can", () => {
    const force = padForce({ off: { x: 0.05, y: 0, z: 0 }, goes: still, inward, firmness: 90 });
    expect(Math.sqrt(dot(force, force))).toBeCloseTo(MOST_PRESS.finger);
  });
});
