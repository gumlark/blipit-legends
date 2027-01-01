import { describe, expect, it } from "vitest";

import { BAT_PROFILE, nearestWood, struckWood, sweepWood } from "./batProfile";
import { BAT, dot, RADIUS } from "./impact";

const zero = { x: 0, y: 0, z: 0 };
const axis = { ...zero, x: 1 };
const pivot = { ...zero, x: BAT.pivot };
const incoming = { ...zero, z: 40 };

// A ball coming straight at the axis stops at a specified centre distance.
const sweep = (x: number, distance: number) =>
  sweepWood({ x, y: 0, z: -0.2 }, incoming, pivot, zero, () => axis, (0.2 - distance) / 40);

describe("wood turned from the knob through the cup", () => {
  it("keeps the knob and handle, without scoring through the hands", () => {
    expect(BAT_PROFILE[0]).toEqual([0, 0]);
    expect(Math.max(...BAT_PROFILE.map(([x]) => x))).toBeCloseTo(BAT.length, 10);
    expect(nearestWood(0.0065, 0.0247).distance).toBeLessThan(0.0001);
    expect(nearestWood(0.13, 0.0122).distance).toBeLessThan(1e-10);
    expect(sweep(0.13, 0)).toBeUndefined();
  });

  it.each([0.215, 0.38, 0.45, 0.56, 0.64, 0.72, 0.84])(
    "locates the outer surface and separates a 0.1 mm miss at %s m",
    (station) => {
      const touch = sweep(station, 0)!;
      expect(touch.station).toBeCloseTo(touch.point.x, 9);
      expect(nearestWood(touch.point.x, -touch.point.z).distance).toBeLessThan(1e-9);
      expect(dot(touch.normal, touch.normal)).toBeCloseTo(1, 8);
      expect(touch.normal.z).toBeLessThan(-0.9);
      const distance = 0.2 - touch.time * 40;
      expect(sweep(station, distance + 0.0001)).toBeUndefined();
      expect(sweep(station, distance - 0.0001)).toBeDefined();
    },
  );

  it("removes the false shoulder of the old 33 mm barrel and restores the far rim", () => {
    expect(sweep(0.56, RADIUS + 0.03)).toBeUndefined();
    expect(sweep(0.85, RADIUS + 0.03)).toBeDefined();
    expect(sweep(0.85, RADIUS + 0.034)).toBeUndefined();
    expect(sweep(0.56, 0)!.normal.x).toBeLessThan(-0.04);
  });

  it("meets the inside lip on an end-on approach without filling the cup", () => {
    const hit = sweepWood({ ...zero, x: 1 }, { ...zero, x: -40 }, pivot, zero, () => axis, 0.005)!;
    expect(hit.station).toBeLessThan(BAT.length);
    expect(hit.station).toBeGreaterThan(0.85);
    expect(hit.radius).toBeGreaterThan(0.01);
    expect(hit.normal.x).toBeGreaterThan(0.8);
    const bat = struckWood(pivot, axis, zero, hit);
    const patch = bat.parts[0]!;
    if (patch.shape.kind !== "box") throw Error("Missing contact face");
    // The outer face is tangent to the confirmed strike, not offset
    // into the ball. Here the bat points along +x, local +y.
    const centre = patch.pose!.position;
    const offset = patch.shape.half.y;
    expect(centre.y + BAT.balance + offset * hit.normal.x).toBeCloseTo(hit.station, 10);
    expect(centre.z + offset * hit.normal.z).toBeCloseTo(hit.point.z, 10);
    expect(bat.mass).toBe(BAT.mass);
    expect(bat.pose.position.x).toBeCloseTo(BAT.balance);
    expect(bat.inertia.x).toBeCloseTo(0.049968, 6);
  });
});

describe("a pitch crossing the widest ring at 40 m/s", () => {
  const x = (0.8 / 0.8505) * BAT.length;
  const reach = RADIUS + 0.0329;
  const middle = 0.002;
  it("includes a closing hit exactly at the last sample and stops short of a miss", () => {
    const start = { x, y: 0, z: -(reach + incoming.z * middle) };
    const until = (t: number) => sweepWood(start, incoming, pivot, zero, () => axis, t);
    expect(until(middle - 0.000001)).toBeUndefined();
    const atEnd = until(middle);
    expect(atEnd?.time).toBeCloseTo(middle, 12);
    expect(atEnd?.normal.z).toBeCloseTo(-1, 10);
    expect(until(middle + 0.000001)?.time).toBeCloseTo(middle, 12);
    // A pitch that runs alongside the same ring just kisses it at the end.
    const tangent = { x, y: reach, z: -incoming.z * middle };
    expect(sweepWood(tangent, incoming, pivot, zero, () => axis, middle)).toBeUndefined();
  });

  it("keeps the incoming surface speed when contact coincides with a change of interval", () => {
    const start = { x, y: 0, z: -(reach + incoming.z * middle) };
    const spin = { ...zero, x: 40 };
    const first = sweepWood(start, incoming, pivot, spin, () => axis, middle);
    const whole = sweepWood(start, incoming, pivot, spin, () => axis, 2 * middle);
    expect(first?.time).toBeCloseTo(middle, 12);
    expect(first?.time).toBeCloseTo(whole!.time, 12);
    expect(first?.surfaceVelocity.y).toBeCloseTo(40 * 0.0329, 9);
    expect(first?.surfaceVelocity).toEqual(whole?.surfaceVelocity);
  });

  const crossing = (overlap: number, spin: number) => {
    let evaluations = 0;
    const hit = sweepWood(
      { x, y: reach - overlap, z: -40 * middle },
      incoming,
      pivot,
      { ...zero, y: spin },
      (time) => {
        evaluations++;
        const angle = spin * (time - middle);
        return { x: Math.cos(angle), y: 0, z: -Math.sin(angle) };
      },
      2 * middle,
    );
    expect(evaluations).toBeLessThan(128);
    return hit;
  };

  it.each([0.0001, 0.00001])(
    "meets the stationary ring at the analytic time for %s m overlap",
    (depth) => {
      const z = Math.sqrt(depth * (2 * reach - depth));
      expect(crossing(depth, 0)?.time).toBeCloseTo(middle - z / 40, 7);
      expect(crossing(-depth, 0)).toBeUndefined();
    },
  );

  it.each([40, 100])("keeps shallow hits at %s rad/s without adding misses", (spin) => {
    // At middle the bat lies along x. The ball is directly above the
    // widest ring. At all other times no point can reach any higher.
    for (const depth of [0.0001, 0.00001]) {
      const touch = crossing(depth, spin);
      expect(touch?.time).toBeLessThan(middle);
      expect(touch?.time).toBeGreaterThan(0);
      expect(crossing(-depth, spin)).toBeUndefined();
    }
  });

  it("does not count a tangent as a closing blow", () => {
    expect(crossing(0, 0)).toBeUndefined();
  });
});
