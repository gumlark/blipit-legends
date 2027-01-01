import { describe, expect, it, vi } from "vitest";

import type { BodyMeasurements, SwingAnswer } from "../contract";
import type { BatPhysics } from "./batPhysics";
import { BAT, WOOD } from "./impact";
import { type BatInterval, measuredSwing } from "./measuredSwing";
import { pitchAtPlate } from "./pitchFlight3d";

vi.mock(import("./pitchFlight3d"), () => ({ pitchAtPlate: vi.fn<typeof pitchAtPlate>() }));

const aim = { x: 0, y: 0 };
const cut = { swing: true, at: 0.4, aim, shape: { loft: -5 } } as const;
const flight = { kind: "fastball", speed: 42, arrives: 0.4, spot: aim, seen: aim } as const;
const pitcher = { throws: "R", movement: 0 } as const;
const by = {
  batter: {
    power: 8,
    contact: -3,
    speed: 0,
    stamina: 0,
    velocity: 0,
    control: 0,
    movement: 0,
    fielding: 0,
  },
  side: "L",
  strategy: "contact",
  strikes: 2,
  protect: true,
  byHand: true,
} as const;
const zero = { x: 0, y: 0, z: 0 };
const interval: BatInterval = {
  offset: -0.01,
  duration: 0.02,
  pivot: zero,
  velocity: { ...zero, z: -2 },
  direction: { ...zero, x: 1 },
  angularVelocity: zero,
};

function setup() {
  const velocity = { ...zero, z: 42 };
  vi.mocked(pitchAtPlate).mockReturnValue({
    release: { ...zero, z: -16.8 },
    releaseVelocity: velocity,
    velocity,
    spin: zero,
    position: zero,
    arrives: flight.arrives,
    crosses: flight.arrives,
    crossing: zero,
    outsideBy: 0,
  });
  const sweepSphereCapsule = vi.fn<BatPhysics["sweepSphereCapsule"]>(() => ({ status: "miss" }));
  const strike = vi.fn<NonNullable<BatPhysics["strike"]>>(() => null);
  const plan = vi.fn<() => readonly BatInterval[] | undefined>(() => [interval]);
  const run = (answer: SwingAnswer, body: BodyMeasurements = {}) =>
    measuredSwing(flight, pitcher, answer, by, body, plan, { sweepSphereCapsule, strike });
  return { plan, run, sweepSphereCapsule, strike };
}

describe("a measured bat in the hitting zone", () => {
  it("leaves takes, attempts to hold up and bunts to their own rules", () => {
    const { plan, run, sweepSphereCapsule } = setup();
    expect(run({ swing: false })).toBeUndefined();
    expect(run({ ...cut, swing: "check" })).toBeUndefined();
    expect(run({ swing: "bunt" })).toBeUndefined();
    expect(plan).not.toHaveBeenCalled();
    expect(sweepSphereCapsule).not.toHaveBeenCalled();
  });

  it("forwards the hitter and defensive cut without leaking the pitch or inventing a plan", () => {
    const { run, plan, sweepSphereCapsule } = setup();
    plan.mockReturnValue(undefined);
    for (const weightKg of [65, 84, 110]) {
      const body = { heightCm: 183, weightKg };
      expect(run(cut, body)).toBeUndefined();
      expect(plan).toHaveBeenLastCalledWith(body, by, cut);
    }
    expect(sweepSphereCapsule).not.toHaveBeenCalled();
  });

  it("never wraps an early or late swing and rejects reversed intervals", () => {
    const { run, plan, sweepSphereCapsule } = setup();
    for (const at of [0.2, 0.6]) expect(run({ ...cut, at })).toBeNull();
    plan.mockReturnValue([{ ...interval, offset: 0.02 }, interval]);
    expect(() => run(cut)).toThrow(RangeError);
    expect(sweepSphereCapsule).not.toHaveBeenCalled();
  });

  it("restores the moving frame at the earliest confirmed touch, even on the taper", () => {
    const { run, sweepSphereCapsule, strike } = setup();
    sweepSphereCapsule.mockImplementation(({ capsule }) => ({
      status: "hit",
      time: capsule.radius === WOOD[1][2] ? 0.005 : 0.008,
      surfaceVelocity: zero,
      point: { ...zero, x: 0.45 },
      normal: { ...zero, z: -1 },
    }));
    strike.mockReturnValue({ velocity: { ...zero, z: -20 }, spin: zero });
    const launch = run(cut);
    expect(strike).toHaveBeenCalledOnce();
    expect(strike.mock.calls[0]![2].velocity).toEqual(interval.velocity);
    expect(strike.mock.calls[0]![2].pose.position.x).toBeCloseTo(BAT.balance - BAT.pivot);
    expect(launch?.after).toBe(-0.005);
    expect(launch?.bat?.point).toEqual([0.45, 0, -0.01]);
    expect(launch?.bat?.surfaceVelocity).toEqual([0, 0, -2]);
  });

  it("does not turn an unresolved approach into contact", () => {
    const { run, sweepSphereCapsule, strike } = setup();
    sweepSphereCapsule.mockReturnValue({ status: "uncertain", from: 0, to: 0.001 });
    expect(run(cut)).toBeNull();
    expect(strike).not.toHaveBeenCalled();
  });
});
