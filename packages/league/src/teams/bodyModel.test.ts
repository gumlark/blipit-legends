import { describe, expect, it } from "vitest";

import { ANATOMY, braceStrength, braceTorque, fallSegments, measureBody } from "./bodyModel";

const reference = { heightCm: 183, weightKg: 95, softness: 0.2, bulk: 0 };

describe("one athlete before equipment", () => {
  it.each([
    [160, 45, -1, 0],
    [186, 75, -0.5, 0.1],
    [183, 95, 0, 0.2],
    [186, 115, 0.8, 0.6],
    [215, 180, 1, 0.8],
    [187, 102, 1, 0],
  ])("accounts for every kilogram at %i cm and %i kg", (heightCm, weightKg, bulk, softness) => {
    const body = { heightCm, weightKg, bulk, softness };
    const { pelvis, chest, head, upperarm, forearm, thigh, shin } = fallSegments(body);
    const total = pelvis + chest + head + 2 * (upperarm + forearm + thigh + shin);
    expect(total).toBeCloseTo(weightKg, 10);
    expect(forearm).toBeCloseTo(0.0223 * weightKg, 10);
    expect(shin).toBeCloseTo(0.057 * weightKg, 10);
    const { size, width, limb, waist } = measureBody(body);
    expect(size).toBeCloseTo(heightCm / 183, 12);
    expect(width).toBeGreaterThanOrEqual(size * 0.8);
    expect(width).toBeLessThanOrEqual(size * 1.25);
    expect(2 * (0.1416 + 0.0271) * (limb - 1)).toBeCloseTo(0.1633 - waist, 12);
  });

  it("keeps endpoints, center of mass and axes distinct", () => {
    expect(ANATOMY.version).toBe(1);
    expect(ANATOMY.limbs.shank.center).toBe(0.4459);
    expect(ANATOMY.joints.bend.axis).toBe("x");
    expect(ANATOMY.joints.turn.axis).toBe("y");
    expect(ANATOMY.joints.side.axis).toBe("z");
    for (const joint of Object.values(ANATOMY.joints)) {
      expect(joint.maxDeg).toBeGreaterThan(joint.minDeg);
      expect(Math.min(joint.negativeNm, joint.positiveNm, joint.zeroRadSec)).toBeGreaterThan(0);
    }
  });

  it("changes lever arm and lean mass independently of total mass", () => {
    expect(braceStrength(reference)).toBeCloseTo(1, 12);
    expect(braceStrength({ ...reference, softness: 0.8 })).toBeLessThan(1);
    expect(braceStrength({ ...reference, heightCm: 201 })).toBeCloseTo(201 / 183, 12);
    expect(braceStrength({ ...reference, weightKg: 115 })).toBeGreaterThan(1);
    expect(fallSegments({ ...reference, bulk: 1 }).thigh).toBeGreaterThan(
      fallSegments(reference).thigh,
    );
  });

  it("limits effort by direction and shortening speed, including a resisting and released joint", () => {
    expect(braceTorque("bend", 500, 0, 1)).toBe(230);
    expect(braceTorque("bend", -500, 0, 1)).toBe(-420);
    expect(braceTorque("bend", -500, -9, 1)).toBe(-210);
    expect(braceTorque("bend", -500, 9, 1)).toBe(-420);
    expect(braceTorque("bend", 500, 19, 1)).toBe(0);
    expect(braceTorque("bend", 500, 0, 0)).toBe(0);
    expect(braceTorque("knee", 10, 0, 1)).toBe(10);
    expect(braceTorque("knee", 300, 0, 0.5)).toBe(80);
  });
});
