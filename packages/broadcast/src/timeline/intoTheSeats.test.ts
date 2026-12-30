import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { describe, expect, it } from "vitest";

import { bendInto } from "./intoTheSeats";

describe("a ball that comes down beside a seat", () => {
  /** Two seconds of a home run, as the engine tells them: a tenth of a second at a time. */
  const speed: Vec3 = [13, -14, -9];
  const at = (t: number) => speed.map((v, i) => [40, 33, -70][i]! + v * t) as unknown as Vec3;
  const legs = Array.from({ length: 20 }, (_, i) => ({
    kind: "flight" as const,
    t0: i / 10,
    t1: (i + 1) / 10,
    from: at(i / 10),
    to: at((i + 1) / 10),
    accel: [0, 0, 0] as Vec3,
  }));
  const seat: Vec3 = [at(1.903)[0] + 1.6, at(1.903)[1] - 0.1, at(1.903)[2] + 1.6];
  const bent = bendInto(legs, 1.903, seat);

  it("ends in the hands there, on time", () => {
    expect(bent.at(-1)!.t1).toBe(1.903);
    bent.at(-1)!.to.forEach((v, i) => expect(v).toBeCloseTo(seat[i]!, 6));
  });

  it("goes over to it without a jump, also when its last leg is only just beginning", () => {
    const place = (t: number) => flightPosition(bent.find(({ t1 }) => t <= t1)!, t);
    const own = Math.hypot(...speed);
    for (let t = 0.01; t < 1.903; t += 0.01) {
      const metres = Math.hypot(...place(t).map((v, i) => v - place(t - 0.01)[i]!));
      expect(metres / 0.01).toBeLessThan(own + 5);
    }
    expect(bent.slice(0, 9)).toEqual(legs.slice(0, 9));
  });
});
