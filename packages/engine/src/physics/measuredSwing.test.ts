import { describe, expect, it, vi } from "vitest";

import type { BodyMeasurements, SwingAnswer } from "../contract";
import type { BatPhysics } from "./batPhysics";
import { struckWood, sweepWood } from "./batProfile";
import { BAT, RADIUS } from "./impact";
import { type BatInterval, measuredSwing } from "./measuredSwing";
import { pitchAtPlate } from "./pitchFlight3d";

vi.mock(import("./batProfile"), () => ({
  sweepWood: vi.fn<typeof sweepWood>(),
  struckWood: vi.fn<typeof struckWood>(),
}));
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
  pivot: { ...zero, x: BAT.pivot - 0.45 },
  velocity: { ...zero, z: -2 },
  direction: { ...zero, x: 1 },
  angularVelocity: zero,
};

const normal = { ...zero, z: -1 };
const touch: NonNullable<ReturnType<typeof sweepWood>> = {
  time: 0.005,
  point: { ...zero, z: -0.02 },
  normal,
  surfaceVelocity: zero,
  ray: normal,
  station: 0.45,
  radius: 0.02,
  distance: RADIUS,
  edge: 16,
  advance: 0,
};

function setup() {
  vi.mocked(sweepWood).mockReset().mockReturnValue(touch);
  vi.mocked(struckWood)
    .mockReset()
    .mockReturnValue({
      parts: [],
      pose: { position: { ...zero, x: 0.13, z: -0.01 }, turn: { ...zero, w: 1 } },
      mass: 0.88,
      inertia: { x: 0.049968, y: 0.00047, z: 0.049968 },
      velocity: zero,
      spin: zero,
    });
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
  const strike = vi.fn<NonNullable<BatPhysics["strike"]>>(() => null);
  const plan = vi.fn<() => readonly BatInterval[] | undefined>(() => [interval]);
  const run = (answer: SwingAnswer, body: BodyMeasurements = {}) =>
    measuredSwing(flight, pitcher, answer, by, body, plan, { strike });
  return { plan, run, strike };
}

describe("a measured bat in the hitting zone", () => {
  it("leaves takes, attempts to hold up and bunts to their own rules", () => {
    const { plan, run, strike } = setup();
    expect(run({ swing: false })).toBeUndefined();
    expect(run({ ...cut, swing: "check" })).toBeUndefined();
    expect(run({ swing: "bunt" })).toBeUndefined();
    expect(plan).not.toHaveBeenCalled();
    expect(sweepWood).not.toHaveBeenCalled();
    expect(strike).not.toHaveBeenCalled();
  });

  it("forwards the hitter and defensive cut without leaking the pitch or inventing a plan", () => {
    const { run, plan, strike } = setup();
    plan.mockReturnValue(undefined);
    for (const weightKg of [65, 84, 110]) {
      const body = { heightCm: 183, weightKg };
      expect(run(cut, body)).toBeUndefined();
      expect(plan).toHaveBeenLastCalledWith(body, by, cut);
    }
    expect(sweepWood).not.toHaveBeenCalled();
    expect(strike).not.toHaveBeenCalled();
  });

  it("never wraps an early or late swing and rejects reversed intervals", () => {
    const { run, plan, strike } = setup();
    for (const at of [0.2, 0.6]) expect(run({ ...cut, at })).toBeNull();
    plan.mockReturnValue([{ ...interval, offset: 0.02 }, interval]);
    expect(() => run(cut)).toThrow(RangeError);
    expect(sweepWood).not.toHaveBeenCalled();
    expect(strike).not.toHaveBeenCalled();
  });

  it("restores the moving frame at the earliest confirmed touch on the taper", () => {
    const { run, strike, plan } = setup();
    plan.mockReturnValue([interval, { ...interval, offset: 0.01 }]);
    strike.mockReturnValue({ velocity: { ...zero, z: -20 }, spin: zero });
    const launch = run(cut);
    expect(sweepWood).toHaveBeenCalledOnce();
    expect(vi.mocked(sweepWood).mock.calls[0]![1]).toEqual({ ...zero, z: 44 });
    expect(struckWood).toHaveBeenCalledWith(
      { ...interval.pivot, z: -0.01 },
      interval.direction,
      zero,
      touch,
    );
    expect(strike).toHaveBeenCalledOnce();
    const [, ball, bat] = strike.mock.calls[0]!;
    expect(ball.position.z).toBeCloseTo(-0.21, 10);
    expect(bat.velocity).toEqual(interval.velocity);
    expect(bat.pose.position.x).toBeCloseTo(BAT.balance - 0.45);
    expect(launch?.after).toBe(-0.005);
    expect(launch?.bat?.point).toEqual([0, 0, -0.03]);
    expect(launch?.bat?.surfaceVelocity).toEqual([0, 0, -2]);
  });

  it("does not turn an unresolved approach into contact", () => {
    const { run, strike } = setup();
    vi.mocked(sweepWood).mockReturnValue(undefined);
    expect(run(cut)).toBeNull();
    expect(struckWood).not.toHaveBeenCalled();
    expect(strike).not.toHaveBeenCalled();
  });

  it("does not turn a confirmed approach without a push into a hit", () => {
    const { run, strike } = setup();
    expect(run(cut)).toBeNull();
    expect(strike).toHaveBeenCalledOnce();
  });
});
