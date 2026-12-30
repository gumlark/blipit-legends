import { describe, expect, it } from "vitest";

import {
  closeAround,
  closedHand,
  DIGITS,
  handBuild,
  handParts,
  type Held,
  jointsOf,
  MOST_PRESS,
  padForce,
} from "./hand";
import { add, dot, RADIUS, scale } from "./impact";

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
    const bent = (radius: number) => {
      const at = { x: 0, y: 0.05, z: -right.palm.z - radius };
      const { middle } = closeAround(right, { at, radius, along: { x: 1, y: 0, z: 0 } }).bends;
      return middle[0] + middle[1] + middle[2];
    };
    expect(bent(0.012)).toBeGreaterThan(bent(0.02) + 0.1);
    expect(bent(0.02)).toBeGreaterThan(bent(0.035) + 0.1);
  });

  const inside = (cm: number, held: Parameters<typeof closeAround>[1]) => {
    const build = handBuild(cm);
    const pose = closeAround(build, held);
    const joints = jointsOf(build, pose);
    let deepest = 0;
    for (const digit of DIGITS)
      for (const bone of [0, 1, 2] as const)
        for (let share = bone === 0 ? 0.4 : 0; share <= 1; share += 0.05) {
          const at = add(scale(joints[digit][bone], 1 - share), joints[digit][bone + 1]!, share);
          const away = add(at, held.at, -1);
          const along = held.along ? dot(away, held.along) : 0;
          const gap = Math.sqrt(dot(away, away) - along * along) - held.radius;
          deepest = Math.max(deepest, build.digits[digit].thick - gap);
        }
    return { deepest, pose };
  };
  const handle = { at: { x: 0, y: 0.05, z: -0.03 }, radius: 0.0125, along: { x: 1, y: 0, z: 0 } };

  it.each([165, 175, 188, 203])("never sinks into a ball or a handle, %i cm tall", (cm) => {
    const deep = { at: { x: 0, y: 0.03, z: -0.055 }, radius: RADIUS };
    for (const held of [ball, deep, handle]) {
      const { deepest, pose } = inside(cm, held);
      expect(pose.fits).toBe(true);
      expect(deepest).toBeLessThan(0.001);
    }
  });

  it("closes a left hand on the mirrored ball or handle just as a right one", () => {
    const flip = ({ x, y, z }: typeof still) => ({ x: -x, y, z });
    const slanted = { at: { x: 0.01, y: 0.05, z: -0.03 }, radius: 0.0125, along: { x: 0.96, y: 0.28, z: 0 } }; // prettier-ignore
    for (const held of [ball, slanted] as Held[]) {
      const { at, along } = held;
      const other = { ...held, at: flip(at), ...(along && { along: flip(along) }) };
      expect(closeAround(handBuild(188, true), other)).toEqual(closeAround(right, held));
    }
  });

  it("says when something doesn't fit", () => {
    expect(closeAround(right, { at: { x: 0, y: 0.12, z: 0 }, radius: RADIUS }).fits).toBe(false);
  });

  it("says so too when only the palm is in the way, of a ball or of a handle", () => {
    const { palm } = right;
    // Low in the hand, where no finger reaches and the thumb is out of the way.
    const place = (deep: number) => ({ x: 0.03, y: -0.04, z: -palm.z - 0.01 + deep });
    const marble = (deep: number) => ({ at: place(deep), radius: 0.01 });
    expect(closeAround(right, marble(0)).fits).toBe(true);
    expect(closeAround(right, marble(0.012)).fits).toBe(false);
    const stick = (deep: number): Held => ({ ...marble(deep), along: { x: 0, y: 1, z: 0 } });
    expect(closeAround(right, stick(0)).fits).toBe(true);
    // Its place is given well beyond the palm, and it still runs through the palm.
    for (const y of [0.15, 0.5, -2])
      expect(closeAround(right, { ...stick(0.002), at: { ...place(0.002), y } }).fits).toBe(false);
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
