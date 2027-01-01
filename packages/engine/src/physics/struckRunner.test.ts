import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BallPath } from "../contract";
import type { BatPhysics } from "./batPhysics";
import { movedLoose } from "./movedThrow";
import { offRunner, type Ran } from "./struckRunner";
import { touchRunner } from "./tag";

vi.mock(import("./tag"), () => ({ touchRunner: vi.fn<typeof touchRunner>() }));
vi.mock(import("./movedThrow"), () => ({ movedLoose: vi.fn<typeof movedLoose>() }));

const throwIn: BallPath = {
  startTick: 90,
  lands: 10,
  leaves: null,
  points: [
    [0, 2, 0.2, 4],
    [1, 2.5, 0.2, 4],
    [2, 3, 0.2, 4],
  ],
  spins: [
    [0, 1, 2, 3],
    [1, 2, 3, 4],
    [2, 4, 5, 6],
  ],
};
const runner: Ran = {
  id: "R",
  from: [2.75, 4],
  to: [2.75, 4.125],
  // Impact at tick 61. This throw passes after landing and before recovery.
  down: 171,
  pushed: { since: 60, tick: 61, change: 4, push: [0, 4] },
};
const flyBall = vi.fn<NonNullable<BatPhysics["flyBall"]>>();
const physics = { flyBall, sweepSphereCapsule: vi.fn<BatPhysics["sweepSphereCapsule"]>() };
const bounce = (id: string, tick: number): BallPath => ({
  startTick: 91,
  lands: tick,
  leaves: null,
  points: [[0, 2.5, 0.2, 4]],
  strikes: [{ id, tick, kind: "runner" }],
});

describe("a throw that may have struck a runner", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(touchRunner).mockReturnValue({ when: 0.5, point: [2.75, 0.2, 4] });
  });
  it("does not send a missed sweep or an unreleased ball to the flight solver", () => {
    vi.mocked(movedLoose).mockReturnValue(bounce("R", 1));
    expect(offRunner(physics, throwIn, 90, runner)).toBeNull();
    expect(touchRunner).not.toHaveBeenCalled();
    vi.mocked(touchRunner).mockReturnValue(null);
    expect(offRunner(physics, throwIn, 92, runner)).toBeNull();
    expect(touchRunner).toHaveBeenCalledOnce();
    expect(movedLoose).not.toHaveBeenCalled();
  });
  it("supplies the pre-impact spin, motion and fallen body to the second flight", () => {
    const path = bounce("R", 0.5);
    vi.mocked(movedLoose).mockImplementation((launch, ball, options) => {
      expect(options).toMatchObject({ startTick: 91, ticks: 50 });
      expect(ball).toEqual({
        from: [2.5, 4],
        height: 0.2,
        velocity: { x: 25, y: 0, z: 0 },
        spin: { x: 2, y: 3, z: 4 },
      });
      launch(
        { position: { x: 2.5, y: 0.2368, z: 4 }, velocity: ball.velocity, spin: ball.spin },
        () => false,
      );
      return path;
    });
    expect(offRunner(physics, throwIn, 92, runner)).toBe(path);
    const [body] = flyBall.mock.calls[0]![0].movers!;
    expect(body).toMatchObject({ kind: "runner", id: "R" });
    expect(body!.poseAt(0).position).toEqual({ x: 2.75, y: 0, z: 4 });
    expect(body!.poseAt(0.02).position).toEqual({ x: 2.75, y: 0, z: 4.125 });
    expect(body!.poseAt(2)).toEqual(body!.poseAt(1));
    expect(body!.parts).toHaveLength(16);
    const sweep = vi.mocked(touchRunner).mock.calls[0]![9]!;
    expect(sweep).toMatchObject({ push: [0, 4] });
    for (const { shape } of body!.parts) {
      if (shape.kind !== "capsule") throw Error("missing runner limb");
      expect(Math.max(shape.from.y, shape.to.y) + shape.radius).toBeLessThan(0.55);
    }
  });
  it("rejects a deflection on another runner or after the contact window", () => {
    vi.mocked(movedLoose)
      .mockReturnValueOnce(bounce("B", 1))
      .mockReturnValueOnce(bounce("R", 2.01));
    expect(offRunner(physics, throwIn, 92, runner)).toBeNull();
    expect(offRunner(physics, throwIn, 92, runner)).toBeNull();
  });
});
