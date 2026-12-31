import { describe, expect, it } from "vitest";

import {
  ANATOMY,
  bodyComposition,
  braceStrength,
  braceTorque,
  fallSegments,
  measureBody,
} from "./bodyModel";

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

describe("estimated tissue in the existing player", () => {
  it.each([
    { heightCm: 173, weightKg: 69, bulk: -1, softness: 0.1 },
    { heightCm: 183, weightKg: 85, bulk: 0, softness: 0.2 },
    { heightCm: 198, weightKg: 112, bulk: 0.8, softness: 0.6 },
    { heightCm: 201, weightKg: 125, bulk: 1, softness: 0 },
    { heightCm: 173, weightKg: 95, bulk: -1, softness: 0.8 },
  ])("preserves the $weightKg kg mass at each joint, including hands and feet", (body) => {
    const split = bodyComposition(body);
    const { pelvis, chest, head, upperarm, forearm, hand, thigh, shin, foot } = split.parts;
    const original = fallSegments(body);
    for (const part of Object.values(split.parts)) {
      expect(part.fat).toBeGreaterThan(0);
      expect(part.muscle).toBeGreaterThanOrEqual(0);
      expect(part.other).toBeGreaterThan(0);
      expect(part.muscle + part.fat + part.other).toBeCloseTo(part.total, 11);
    }
    expect(hand.total).toBeCloseTo(body.weightKg * 0.0061, 11);
    expect(foot.total).toBeCloseTo(body.weightKg * 0.0137, 11);
    expect(hand.total + forearm.total).toBeCloseTo(original.forearm, 11);
    expect(foot.total + shin.total).toBeCloseTo(original.shin, 11);
    for (const key of ["total", "muscle", "fat", "other"] as const) {
      const arms = upperarm[key] + forearm[key] + hand[key];
      const legs = thigh[key] + shin[key] + foot[key];
      expect(pelvis[key] + chest[key] + head[key] + 2 * (arms + legs)).toBeCloseTo(split[key], 10);
    }
    expect(split.total).toBe(body.weightKg);
    expect(split.fat).toBeCloseTo(body.weightKg * (0.08 + 0.2 * body.softness), 10);
    expect(split.fat + split.muscle + split.other).toBeCloseTo(body.weightKg, 10);
    expect(2 * (upperarm.muscle + forearm.muscle + hand.muscle)).toBeCloseTo(
      0.14 * split.muscle,
      10,
    );
    expect(2 * (thigh.muscle + shin.muscle + foot.muscle)).toBeCloseTo(0.49 * split.muscle, 10);
    expect(chest.muscle + pelvis.muscle).toBeCloseTo(0.37 * split.muscle, 10);
  });

  it("separates estimated muscle from fat-free mass and changing body shape", () => {
    const mid = bodyComposition(reference);
    const broad = bodyComposition({ ...reference, bulk: 1 });
    const soft = bodyComposition({ ...reference, bulk: 1, softness: 0.8 });
    expect(mid.muscle).toBeCloseTo(95 * 0.88 * 0.46, 10);
    expect(broad.fat).toBeCloseTo(mid.fat, 10);
    expect(broad.muscle).toBeGreaterThan(mid.muscle);
    expect(soft.muscle).toBeLessThan(mid.muscle);
    expect(soft.fat).toBeGreaterThan(mid.fat);
    expect(soft.parts.pelvis.fat).toBeGreaterThan(broad.parts.pelvis.fat);
  });
});
