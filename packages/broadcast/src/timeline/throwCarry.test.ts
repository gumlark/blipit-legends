import type { BallPath } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { GRAVITY } from "@blipit/scene3d/field/geometry";
import { flight, flightPosition, flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import { expect, it } from "vitest";

import { recordedThrow, TICKS } from "./recordedBall";
import { throwCarry } from "./throwCarry";

/** Half the air density times cross section over mass, a metre: 1.19 kg/m³, 145 g, 7.32 cm across. */
const AIR = (0.5 * 1.19 * Math.PI * 0.0366 ** 2) / 0.145;

/** A real throw, worked out in small steps of drag, lift and gravity: how far and high it is at each. */
const realThrow = (far: number, seconds: number) => {
  const fly = (out: number, up: number) => {
    let [x, y, vx, vy] = [0, 0, out, up];
    const way: [number, number][] = [[0, 0]];
    const step = seconds / 500;
    for (let i = 0; i < 500; i++) {
      const push = AIR * Math.hypot(vx, vy);
      const [ax, ay] = [push * (-0.34 * vx - 0.18 * vy), push * (0.18 * vx - 0.34 * vy) - GRAVITY];
      x += (vx + (ax * step) / 2) * step;
      y += (vy + (ay * step) / 2) * step;
      vx += ax * step;
      vy += ay * step;
      way.push([x, y]);
    }
    return way;
  };
  let [out, up] = [far / seconds, 0];
  for (let i = 0; i < 40; i++) {
    const [x, y] = fly(out, up)[500];
    out += (far - x) / seconds;
    up -= y / seconds;
  }
  return fly(out, up);
};

it.each([
  ["a short throw", 20, 0.6],
  ["shortstop to first", 38, 1.12],
  ["catcher to second", 38.8, 1.2],
  ["an outfielder's", 66, 2.14],
])("flies like a real ball: %s", (_, far, seconds) => {
  const [from, to]: [Vec3, Vec3] = [
    [0, 1.5, 0],
    [0, 1.5, -far],
  ];
  const seg = flight(0, seconds, from, to, throwCarry(from, to, seconds));
  realThrow(far, seconds).forEach(([x, y], i) => {
    const at = flightPosition(seg, (i / 500) * seconds);
    expect(Math.abs(-at[2] - x)).toBeLessThan(0.1 + 0.005 * far);
    expect(Math.abs(at[1] - 1.5 - y)).toBeLessThan(0.1 + 0.003 * far);
  });
  const speed = (t: number) => Math.hypot(...flightVelocity(seg, t));
  expect(speed(0)).toBeGreaterThan(speed(seconds));
});

/** The engine's own arc: even pace, no spin. */
const engineThrow = (far: number, seconds: number, after: BallPath["points"] = []): BallPath => ({
  ...{ startTick: 0, lands: seconds * TICKS, leaves: null },
  points: [
    ...Array.from({ length: 9 }, (_, i): BallPath["points"][number] => {
      const t = (i / 8) * seconds;
      return [t * TICKS, 0, (GRAVITY * t * (seconds - t)) / 2, (-far * i) / 8];
    }),
    ...after,
  ],
});

it("lowers a recorded throw, and keeps when and where it leaves, lands and arrives", () => {
  const hand: Vec3 = [0.2, 1.8, -0.4];
  const caught = recordedThrow(engineThrow(38, 1.12), 1.12, 5, 6.12, hand, [0.3, 1.4, -37.6]);
  expect(caught[0]).toMatchObject({ t0: 5, from: hand });
  expect(caught.at(-1)).toMatchObject({ t1: 6.12, to: [0.3, 1.4, -37.6] });
  const middle = caught.find(({ t1 }) => t1 > 5.55)!.to;
  expect(middle[1] - 1.6).toBeGreaterThan(0.75);
  expect(middle[1] - 1.6).toBeLessThan(1.15);
  caught.slice(1).forEach((seg, i) => {
    const [a, b] = [flightVelocity(caught[i], seg.t0), flightVelocity(seg, seg.t0)];
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.3);
  });

  const hop: BallPath["points"] = [
    [60, 0, 0.4, -40.5],
    [65, 0, 0.5, -43],
  ];
  const short = recordedThrow(engineThrow(38, 1.12, hop), 1.3, 5, 6.3, hand, [0, 0.5, -43]);
  const landing = short.find(({ t1 }) => Math.abs(t1 - 6.12) < 1e-6)!;
  expect(landing.to[2]).toBeCloseTo(-38, 0);
  expect(landing.to[1]).toBeLessThan(0.05);
});

it("does not shoot up off the ground into a glove at the waist", () => {
  const path = engineThrow(38, 1.12, [[60, 0, 0.1, -40.5]]);
  const legs = recordedThrow(path, 1.15, 5, 6.15, [0, 1.8, 0], [0, 1.1, -39]);
  legs.forEach((leg) => expect(flightVelocity(leg, leg.t1)[1]).toBeLessThan(12));
  expect(legs.at(-1)!.to).toEqual([0, 1.1, -39]);
});
