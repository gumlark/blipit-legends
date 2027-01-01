import { describe, expect, it } from "vitest";

import { bodyResponse, releaseHeight } from "./bodyResponse";
import type { BodyFrame, BodyRig } from "./bodyRig";

type Point = BodyFrame["velocity"];
const still: Point = [0, 0, 0];
const frame = (groundImpulse: Point, vertical = 0, hand = 0): BodyFrame => ({
  pelvis: still,
  chest: still,
  head: still,
  kneeL: still,
  kneeR: still,
  footL: still,
  footR: still,
  elbowL: still,
  elbowR: still,
  handL: still,
  handR: still,
  lean: 0,
  twist: 0,
  velocity: [0, vertical, 0],
  handVelocity: [hand, 0, 0],
  groundImpulse,
});

const profile = (massKg: number, grip: number): BodyRig => ({
  massKg,
  grip,
  heightCm: 183,
  stepSeconds: 0.02,
  // The first sample is the initial state. Five intervals after it span 100 ms.
  run: [frame([999, 0, 0]), ...[0, 4, 4, 4, 4, 4].map((x) => frame([x, 0, 0]))],
  field: [frame(still), ...[0, 0, 120, 0, 0].map((y) => frame([0, y, 0]))],
  slide: Array.from({ length: 6 }, (_, i) => frame([0, 24, 0], -2 + i / 2)),
  throw: [0, 7, 10, 8].map((speed) => frame(still, 0, speed)),
  knees: [0, 7, 6].map((speed) => frame(still, 0, speed)),
});

describe("support measured at the feet and throwing hand", () => {
  it("uses the strongest sustained plant, including the last interval", () => {
    const result = bodyResponse(profile(80, 0.8));
    expect(result.drive).toBeCloseTo(20 / (80 * 0.1), 10);
    expect(result.stop).toBeCloseTo((0.8 * 120) / (80 * 0.1), 10);
    expect(result.brace).toBeCloseTo(0.8 * (15 - 9.81), 10);
    expect(result.landing).toBe(2.5);
    expect(result.windup).toBe(0.04);
    expect(result.kneeWindup).toBe(0.02);
    expect(result.kneeRatio).toBeCloseTo(0.7, 10);
  });

  it("releases at the hand height at peak speed for each supporting limb", () => {
    const rig = profile(80, 0.8);
    rig.throw[2]!.handR = [0, 1.69, 0];
    rig.knees![1]!.handR = [0, 1.07, 0];
    const body = bodyResponse(rig);
    expect(releaseHeight(body, false)).toBe(1.69);
    expect(releaseHeight(body, true)).toBe(1.07);
    delete rig.knees;
    expect(releaseHeight(body, true)).toBe(0.84);
    expect(releaseHeight(undefined, false)).toBe(1.2);
  });

  it("reduces acceleration at fixed impulse and limits braking to available grip", () => {
    const heavy = bodyResponse(profile(125, 0.8));
    expect(heavy.drive).toBeCloseTo(1.6);
    expect(heavy.stop).toBeCloseTo(7.68);
    expect(heavy.brace).toBe(0);
    expect(bodyResponse(profile(80, 0))).toMatchObject({ stop: 0, brace: 0, drive: 2.5 });
  });

  it("does not amplify a kneeling throw or invent a plant in a legacy profile", () => {
    const rig = profile(80, 0.8);
    rig.knees = [frame(still, 0, 15)];
    expect(bodyResponse(rig).kneeRatio).toBe(1);
    delete rig.knees;
    rig.run = [];
    rig.field = [];
    rig.slide = [];
    expect(bodyResponse(rig)).toMatchObject({
      drive: 0,
      stop: 0,
      brace: 0,
      landing: 0,
      kneeWindup: 0.04,
      kneeRatio: undefined,
    });
  });
});
