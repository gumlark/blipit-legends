import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { buildTagArm } from "./tagArm";

beforeAll(async () => {
  await loadPhysics();
});

describe("tagging arm", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the same plain travel samples after a fresh solve", () => {
    const release = vi.spyOn(R.World.prototype, "free");
    const arm = buildTagArm(R);
    expect(release).toHaveBeenCalledTimes(2);
    expect(buildTagArm(R)).toStrictEqual(arm);
    expect(JSON.parse(JSON.stringify(arm))).toStrictEqual(arm);
    expect(arm.stepSeconds).toBe(0.02);
    expect(arm.standing).not.toEqual(arm.skid);
  });

  it.each(["standing", "skid"] as const)(
    "accelerates from gather into a bounded %s tag",
    (pose) => {
      const arm = buildTagArm(R);
      const travel = arm[pose];
      expect(travel).toHaveLength(11);
      expect(travel[0]).toBe(0);
      const speed = travel.slice(1).map((distance, i) => (distance - travel[i]) / arm.stepSeconds);
      expect(speed[0]).toBeGreaterThan(0);
      expect(speed[0]).toBeLessThan(3);
      expect(Math.min(...speed)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...speed)).toBeLessThan(12);
      expect(speed.at(-1)).toBeLessThan(Math.max(...speed) / 2);
      const acceleration = speed.slice(1).map((v, i) => Math.abs(v - speed[i]) / arm.stepSeconds);
      expect(Math.max(...acceleration)).toBeLessThan(200);
      const needed = pose === "standing" ? Math.hypot(0.76, 0.77) : Math.hypot(0.59, 0.24);
      expect(travel[5]).toBeLessThan(needed);
      expect(travel[10]).toBeGreaterThanOrEqual(needed);
    },
  );

  it("slows both sweeps when the shoulder and elbow have less torque", () => {
    const full = buildTagArm(R);
    const joint = R.RevoluteImpulseJoint.prototype;
    const setForce = joint.setMotorMaxForce;
    vi.spyOn(joint, "setMotorMaxForce").mockImplementation(function (
      this: R.RevoluteImpulseJoint,
      limit,
    ) {
      setForce.call(this, limit / 2);
    });
    const limited = buildTagArm(R);
    expect(limited.standing[5]).toBeLessThan(full.standing[5]);
    expect(limited.skid[5]).toBeLessThan(full.skid[5]);
  });

  it("rejects non-finite solver output", () => {
    vi.spyOn(R.Collider.prototype, "translation").mockReturnValueOnce({ x: NaN, y: 0, z: 0 });
    expect(() => buildTagArm(R)).toThrow("Invalid tag reach");
  });

  it("frees the world if the solver fails", () => {
    const release = vi.spyOn(R.World.prototype, "free");
    vi.spyOn(R.World.prototype, "step").mockImplementationOnce(() => {
      throw new Error("solve failed");
    });
    expect(() => buildTagArm(R)).toThrow("solve failed");
    expect(release).toHaveBeenCalledOnce();
  });
});
