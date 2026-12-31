import R from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import { type Loose, strike, type Struck, type Vector } from "./index";

beforeAll(() => R.init());

const still = { x: 0, y: 0, z: 0 };
const hardball = { radius: 0.0366, mass: 0.145, bounce: 1, grip: 1 };
/** A round stick of 0.9 kg along x, 80 cm long and 6 cm thick, that comes the ball's way. */
const stick = (more: Partial<Loose> = {}, bounce = 0.5, grip = 0.15): Loose => ({
  parts: [
    {
      shape: {
        kind: "capsule",
        from: { x: -0.4, y: 0, z: 0 },
        to: { x: 0.4, y: 0, z: 0 },
        radius: 0.03,
      },
      surface: { bounce, grip },
    },
  ],
  pose: { position: still },
  velocity: { x: 0, y: 0, z: -30 },
  spin: still,
  mass: 0.9,
  inertia: { x: 0.0005, y: 0.05, z: 0.05 },
  ...more,
});
/** Touching the stick at `x`, with its middle higher or lower than the stick's by `up` of their radii. */
const pitch = (x = 0, up = 0, spin: Vector = still): Struck => {
  const reach = 0.0366 + 0.03;
  return {
    position: { x, y: up * reach, z: -Math.sqrt(1 - up * up) * reach },
    velocity: { x: 0, y: 0, z: 40 },
    spin,
  };
};
/** Two bodies that meet head on, by the book. `heavy` is the mass that the ball feels. */
const headOn = (heavy: number, bounce: number) =>
  40 - (70 * (1 + bounce) * heavy) / (heavy + 0.145);

describe("a blow", () => {
  it("sends the ball back as fast as two masses and a bounce say", () => {
    const { velocity, spin } = strike(R, hardball, pitch(), stick())!;
    expect(velocity.z).toBeCloseTo(headOn(0.9, 0.5), 1);
    expect(Math.abs(velocity.x) + Math.abs(velocity.y)).toBeLessThan(0.05);
    expect(Math.hypot(spin.x, spin.y, spin.z)).toBeLessThan(2);
  });

  it("feels less of the stick far from its middle", () => {
    const { velocity } = strike(R, hardball, pitch(0.3), stick())!;
    const heavy = 1 / (1 / 0.9 + (0.3 * 0.3) / 0.05);
    expect(velocity.z).toBeCloseTo(headOn(heavy, 0.5), 1);
  });

  it("takes the bounce of the part that was struck", () => {
    const parts = [0.1, 0.6].map((bounce, i) => ({
      shape: { kind: "box" as const, half: { x: 0.1, y: 0.03, z: 0.03 } },
      pose: { position: { x: i ? 0.1 : -0.1, y: 0, z: 0 } },
      surface: { bounce, grip: 0.15 },
    }));
    const from = (x: number) =>
      strike(
        R,
        hardball,
        { ...pitch(), position: { x, y: 0, z: -0.0666 } },
        stick({ parts, inertia: { x: 1000, y: 1000, z: 1000 } }),
      )!.velocity.z;
    expect(from(-0.1)).toBeCloseTo(headOn(0.9, 0.1), 1);
    expect(from(0.1)).toBeCloseTo(headOn(0.9, 0.6), 1);
  });

  it("isn't livelier for a lively neighbour of the part that was struck", () => {
    const parts = [0.1, 0.6].map((bounce, i) => ({
      shape: {
        kind: "capsule" as const,
        from: { x: i ? 0 : -0.4, y: 0, z: 0 },
        to: { x: i ? 0.4 : 0, y: 0, z: 0 },
        radius: 0.03,
      },
      surface: { bounce, grip: 0.15 },
    }));
    // A tenth of a millimetre on the dull side of the edge between them.
    const { velocity } = strike(R, hardball, pitch(-0.0001), stick({ parts }))!;
    expect(velocity.z).toBeCloseTo(headOn(0.9, 0.1), 1);
  });

  it("lifts a ball that is struck below its middle and gives it backspin", () => {
    const [high, low] = [0.35, -0.35].map((up) => strike(R, hardball, pitch(0, up), stick())!);
    expect(high!.velocity.y).toBeGreaterThan(10);
    expect(high!.spin.x).toBeGreaterThan(100);
    expect(low!.velocity.y).toBeCloseTo(-high!.velocity.y, 1);
    expect(low!.spin.x).toBeCloseTo(-high!.spin.x, 0);
  });

  it("rubs with the bounce as well as with the stop", () => {
    // Slides all through the blow, so friction is the grip times the whole push.
    const { velocity } = strike(
      R,
      hardball,
      { ...pitch(), spin: { x: 2000, y: 0, z: 0 } },
      stick(),
    )!;
    expect(Math.abs(velocity.y) / (40 - velocity.z)).toBeCloseTo(0.15, 2);
  });

  it("springs back sideways once it grips, and no more than the grip holds", () => {
    const spun = (sideways: number, grip: number) => {
      const { spin } = strike(R, { ...hardball, sideways }, pitch(0, 0.1), stick({}, 0.5, grip))!;
      return spin.x;
    };
    expect(spun(0.3, 0.5) / spun(0, 0.5)).toBeCloseTo(1.3, 2);
    expect(spun(0.3, 0.02) / spun(0, 0.02)).toBeCloseTo(1, 1);
  });

  it("is none if they are apart or part already", () => {
    expect(strike(R, hardball, { ...pitch(), position: { x: 0, y: 1, z: 0 } }, stick())).toBeNull();
    expect(strike(R, hardball, pitch(), stick({ velocity: { x: 0, y: 0, z: 60 } }))).toBeNull();
  });

  it("comes out the same each time", () => {
    const once = strike(R, hardball, pitch(0.1, 0.2), stick());
    strike(R, hardball, pitch(0.3, -0.2), stick());
    expect(strike(R, hardball, pitch(0.1, 0.2), stick())).toEqual(once);
  });
});
