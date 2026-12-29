import { describe, expect, it } from "vitest";

import { diceFor } from "../random";
import { battedPath, landingOf } from "./ball";
import type { BatPhysics, BatTouch, Vector } from "./batPhysics";
import { add, BAT, cross, dot, effectiveMass, RADIUS, rebound, SWEET } from "./impact";
import { planBat, sweptSwingAt } from "./sweptSwing";

const zero = { x: 0, y: 0, z: 0 };
const ball = { velocity: { ...zero, z: 38 }, spin: zero };
const sweet = {
  status: "hit",
  point: zero,
  time: 0.01,
  normal: { ...zero, z: -1 },
  surfaceVelocity: { ...zero, z: -32 },
} as const;
const average = {
  contact: 0,
  power: 0,
  velocity: 0,
  fielding: 0,
  stamina: 0,
  movement: 0,
  control: 0,
  speed: 0,
};
const by = {
  batter: average,
  side: "R",
  strategy: "balanced",
  protect: false,
  strikes: 0,
} as const;
const cut = { swing: true, at: 0.4, aim: { x: 0, y: 0 } } as const;
const flight = { kind: "fastball", speed: 42, arrives: 0.4, spot: cut.aim, seen: cut.aim } as const;
const length = (v: Vector) => Math.sqrt(dot(v, v));

describe("wood bat impact", () => {
  it("reproduces the free bat calculation for a centered collision", () => {
    expect(effectiveMass(BAT.balance)).toBeCloseTo(0.88, 5);
    expect(effectiveMass(SWEET)).toBeCloseTo(0.684, 2);
    const launch = rebound(ball, sweet, SWEET, 0.033)!;
    expect(launch.speed).toBeCloseTo(
      32 + ((0.452 - 0.145 / effectiveMass(SWEET)) / (1 + 0.145 / effectiveMass(SWEET))) * 70,
      2,
    );
    expect(launch.angle).toBe(0);
    expect(launch.spin).toEqual([0, 0, 0]);
    expect(rebound(ball, sweet, 0.48, 0.024)!.speed).toBeLessThan(launch.speed);
    expect(rebound(ball, sweet, 0.825, 0.033)!.speed).toBeLessThan(launch.speed);
    expect(rebound(ball, { ...sweet, normal: { ...zero, z: 1 } }, SWEET, 0.033)).toBeNull();
  });
  it("changes spin direction with the offset and sheds energy on a glancing blow", () => {
    const tilt = (up: number) =>
      rebound(
        ball,
        { ...sweet, normal: { x: 0, y: up, z: -Math.sqrt(1 - up * up) } },
        SWEET,
        0.033,
      )!;
    const over = tilt(-0.25),
      under = tilt(0.25);
    expect(under.spin![0]).toBeGreaterThan(0);
    expect(over.spin![0]).toBe(-under.spin![0]);
    expect(under.angle).toBeGreaterThan(0);
    expect(over.angle).toBe(-under.angle);
    expect(tilt(0.7).speed).toBeLessThan(under.speed);
  });
  it("applies power once to the bat, preserves the strike point and mirrors hands", () => {
    const speeds = [-20, 0, 20].map((power) => {
      const { rate } = planBat(cut, { ...by, batter: { ...average, power } }, diceFor(2, 1));
      return rate * (SWEET - BAT.pivot);
    });
    expect(speeds[0]).toBeLessThan(speeds[1]!);
    expect(speeds[1]).toBeLessThan(speeds[2]!);
    const right = planBat(cut, by, diceFor(2, 1));
    const left = planBat(cut, { ...by, side: "L" }, diceFor(2, 1));
    expect(right.pivot.x).toBe(-left.pivot.x);
    expect(right.direction(0.005).x).toBe(-left.direction(0.005).x);
    expect(right.direction(0.005).z).toBeLessThan(right.direction(0).z);
    expect(length(right.angularVelocity)).toBeCloseTo(right.rate, 6);
    expect(planBat(cut, { ...by, protect: true }, diceFor(2, 1)).rate).toBeLessThan(right.rate);
  });
  it("takes the earliest measured contact and never awards a miss or an uncertain graze as a hit", () => {
    const result = (physics: BatPhysics) => sweptSwingAt(flight, cut, by, diceFor(1, 3), physics);
    expect(result({ sweepSphereCapsule: () => ({ status: "miss" }) })).toEqual({ hit: "miss" });
    expect(
      result({ sweepSphereCapsule: () => ({ status: "uncertain", from: 0, to: 0.001 }) }),
    ).toEqual({ hit: "miss" });
    const hit = (time: number): BatTouch => ({ ...sweet, time });
    const only = result({ sweepSphereCapsule: () => hit(0.03) });
    const both = result({
      sweepSphereCapsule: ({ capsule }) => hit(capsule.radius === 0.033 ? 0.03 : 0.04),
    });
    expect(both).toEqual(only);
    expect(both.hit).toBe("ball");
  });
  it.each(["R", "L"] as const)("records the bat axis, angular velocity and spin for %s", (side) => {
    const handed = side === "R" ? 1 : -1;
    const degrees = Math.PI / 180;
    const hit = (offset: number) => {
      const result = sweptSwingAt(
        flight,
        cut,
        { ...by, side },
        { chance: () => 0.5, normal: () => 0 },
        {
          sweepSphereCapsule: ({ sphere, capsule }) => {
            if (capsule.radius !== 0.033) return { status: "miss" };
            // At the nominal time the bat has turned 75 degrees since the start of the sweep.
            const time = (75 * degrees) / length(capsule.angularVelocity);
            const normal = { x: 0, y: offset, z: -Math.sqrt(1 - offset * offset) };
            const centre = add(sphere.position, sphere.velocity, time);
            const point = add(centre, normal, -0.0368);
            const surfaceVelocity = cross(capsule.angularVelocity, add(point, capsule.pivot, -1));
            return { status: "hit", normal, time, point, surfaceVelocity };
          },
        },
        { throws: side, movement: 0 },
      );
      if (result.hit !== "ball" || !result.launch.bat) throw new Error("Expected measured contact");
      return result.launch;
    };
    const lifted = hit(0.26),
      beaten = hit(-0.26);
    const bat = lifted.bat!;
    const [x, y, z] = bat.direction;
    // Independent expansion of a 30° barrel tilt, 10° attack and 4° pull.
    expect(x * handed).toBeCloseTo(Math.cos(30 * degrees) * Math.cos(4 * degrees), 4);
    expect(y).toBeCloseTo(
      -0.5 * Math.cos(10 * degrees) * Math.cos(4 * degrees) +
        Math.sin(10 * degrees) * Math.sin(4 * degrees),
      4,
    );
    expect(z).toBeCloseTo(
      -0.5 * Math.sin(10 * degrees) * Math.cos(4 * degrees) -
        Math.cos(10 * degrees) * Math.sin(4 * degrees),
      4,
    );
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 3);
    expect(bat.angularVelocity[1] * handed).toBeGreaterThan(0);
    expect(bat.surfaceVelocity[2]).toBeLessThan(-25);
    expect(lifted.after).toBe(0);
    expect(lifted.spin![0]).toBeGreaterThan(0);
    expect(beaten.spin![0]).toBeLessThan(0);
    expect(lifted.angle).toBeGreaterThan(beaten.angle);
    expect(lifted.origin![1] - bat.point[1]).toBeCloseTo(bat.normal[1] * 0.0368, 3);
  });

  it("gives a repeatable spread of real bat speeds and angles for a fixed swing", () => {
    const sample = (seed: number, contact: number, pitch = 61) => {
      const {
        rate,
        direction,
        angularVelocity: w,
      } = planBat(cut, { ...by, batter: { ...average, contact } }, diceFor(seed, pitch));
      const axis = direction(0);
      return {
        mph: (rate * (SWEET - BAT.pivot)) / 0.44704,
        attack: (Math.asin((w.z * axis.x - w.x * axis.z) / rate) * 180) / Math.PI,
        tilt: (Math.acos(Math.abs(w.y) / rate) * 180) / Math.PI,
      };
    };
    expect(sample(1, 0)).toEqual(sample(1, 0));
    expect(sample(1, 0, 62)).not.toEqual(sample(1, 0));
    const spread = (contact: number, key: keyof ReturnType<typeof sample>) => {
      const values = Array.from({ length: 1024 }, (_, i) => sample(i + 1, contact)[key]);
      const n = values.length;
      const mean = values.reduce((s, v) => s + v, 0) / n;
      return Math.sqrt(values.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (n - 1));
    };
    for (const key of ["mph", "attack", "tilt"] as const) {
      const skilled = spread(20, key);
      expect(skilled).toBeGreaterThan(1);
      expect(skilled).toBeLessThan(spread(-20, key));
    }
    expect(spread(0, "mph")).toBeCloseTo(3.6, 0);
    expect(spread(0, "tilt")).toBeCloseTo(3.4, 0);
  });

  it("keeps the bat geometry independent of where the ball really goes", () => {
    const paths = (x: number) => {
      const poses: unknown[] = [];
      sweptSwingAt({ ...flight, spot: { x, y: 0 } }, cut, by, diceFor(8, 2), {
        sweepSphereCapsule: ({ capsule }) => {
          poses.push(capsule);
          return { status: "miss" };
        },
      });
      return poses;
    };
    // The three sections of the bat, and each again for a ball that only brushes it.
    expect(paths(1)).toHaveLength(6);
    expect(paths(1)).toEqual(paths(-1));
  });
});

describe("collision spin in flight", () => {
  const launch = { angle: 22, speed: 39, spray: 0 };
  const carry = (x: number) => -landingOf(battedPath({ ...launch, spin: [x, 0, 0] }, 0))[1];
  it("carries backspin farther than topspin and bends opposite ways with sidespin", () => {
    expect(carry(160)).toBeGreaterThan(carry(0));
    expect(carry(0)).toBeGreaterThan(carry(-160));
    const across = (y: number) => landingOf(battedPath({ ...launch, spin: [0, y, 0] }, 0))[0];
    expect(across(110)).toBeLessThan(-1);
    expect(across(-110)).toBeCloseTo(-across(110), 2);
  });

  it("uses the measured origin and follows changes in the air", () => {
    const shot = {
      ...launch,
      spin: [190, 25, 0] as [number, number, number],
      origin: [0.04, 0.8, -0.56] as [number, number, number],
    };
    const path = (wind: number, celsius = 22) => battedPath(shot, 3, { wind: [0, wind], celsius });
    const [x, y, z] = shot.origin;
    expect(path(0).points[0]).toEqual([0, x, y - RADIUS, z]);
    const low = battedPath({ ...shot, origin: [x, RADIUS, z], angle: -5 }, 0);
    expect(low.points[0]![2]).toBe(0);
    expect(low.lands).toBe(0);
    expect(landingOf(path(-5))[1]).toBeLessThan(landingOf(path(5))[1]);
    expect(landingOf(path(0, 36))[1]).toBeLessThan(landingOf(path(0, 4))[1]);
  });
  it("lets a high popup settle after a long series of hops", () => {
    const path = battedPath({ speed: 52, angle: 80, spray: -45, spin: [0, -150, 0] }, 0);
    expect(path.points[path.points.length - 1]![2]).toBe(0);
  });
  it("bounds time and height across grounders, flies, walls, popups and fouls", () => {
    for (const angle of [-68, -13, 0, 17, 33, 74])
      for (const spray of [-72, -44, 0, 36, 100])
        for (const rotation of [-350, 0, 350]) {
          const shot = {
            speed: 47,
            angle,
            spray,
            spin: [rotation, -120, 0] as [number, number, number],
          };
          const path = battedPath(shot, 5);
          const { points, lands, leaves } = path;
          expect(lands).toBeGreaterThanOrEqual(0);
          expect(lands).toBeLessThanOrEqual(points[points.length - 1]![0]);
          expect(
            points.every(
              ([t, x, y, z], i) =>
                Number.isFinite(t + x + y + z) && y >= 0 && (!i || t > points[i - 1]![0]),
            ),
          ).toBe(true);
          if (!leaves) expect(points[points.length - 1]![2]).toBe(0);
        }
  });
});
