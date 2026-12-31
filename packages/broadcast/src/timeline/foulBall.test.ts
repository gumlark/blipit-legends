import type { BallPath } from "@blipit/engine";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { handsNear } from "@blipit/scene3d/renderer/ballpark/stands";
import type { RecordedPitch } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { followFoul, foulLaunch, planFoul } from "./foulBall";

const bunted: RecordedPitch = {
  flight: {
    kind: "curveball",
    speed: 35,
    arrives: 0.48,
    spot: { x: 0, y: 0 },
    seen: { x: 0, y: 0 },
  },
  call: "foul",
  swing: { swing: "bunt" },
  launch: null,
  path: null,
  track: null,
  steps: [],
};
const swung = (at: number, height = 0): RecordedPitch => ({
  ...bunted,
  swing: { swing: true, at: bunted.flight.arrives + at, aim: { x: 0, y: height } },
});

describe("planFoul", () => {
  it("ends every foul in somebody's hands, at the screen or on the ground", () => {
    const floating: string[] = [];
    for (const speed of [12, 20, 28, 36, 45])
      for (let angle = -50; angle <= 85; angle += 9)
        for (let spray = 46; spray <= 180; spray += 7)
          for (const side of [-1, 1]) {
            const { kind, to, rolls } = planFoul({ speed, angle, spray: spray * side });
            const seat = handsNear(to[0], to[2]);
            const held = kind === "stands" && seat !== null && Math.abs(seat[1] - to[1]) < 1e-9;
            const screen = kind === "back" && !rolls && to[1] > 0;
            const down = Math.abs(to[1] - BALL_RADIUS) < 1e-9 && rolls !== undefined;
            if (!held && !screen && !down) floating.push(`${speed} m/s, ${angle}, ${spray * side}`);
            if (rolls) expect(distanceToWall(rolls.to[0], rolls.to[2])).toBeGreaterThan(-0.1);
          }
    expect(floating).toEqual([]);
  });

  it("goes up the side the engine sent it to", () => {
    for (const spray of [-95, -60, 60, 95])
      expect(Math.sign(planFoul({ speed: 30, angle: 35, spray }).to[0])).toBe(Math.sign(spray));
  });

  it("gives a high pop near the plate its time in the air", () => {
    const pop = planFoul({ speed: 25, angle: 82, spray: 70 });
    expect(pop.kind).toBe("chopper");
    expect(pop.hang).toBeGreaterThan(4);
    expect(Math.hypot(pop.to[0], pop.to[2])).toBeLessThan(15);
  });
});

describe("foulLaunch", () => {
  it("keeps a bunted foul on the ground, close to the plate", () => {
    const { kind, to, hang } = planFoul(foulLaunch(bunted, "R"));
    expect(kind).toBe("chopper");
    expect(hang).toBeLessThan(0.5);
    expect(Math.hypot(to[0], to[2])).toBeLessThan(4);
  });

  it("pulls the early ones and sends the late ones the other way, for both kinds of hitter", () => {
    expect(foulLaunch(swung(-0.015), "R").spray).toBeLessThan(0);
    expect(foulLaunch(swung(0.015), "R").spray).toBeGreaterThan(0);
    expect(foulLaunch(swung(-0.015), "L").spray).toBeGreaterThan(0);
    expect(foulLaunch(swung(0.015), "L").spray).toBeLessThan(0);
  });

  it("sends one that was barely nicked from below straight back", () => {
    expect(planFoul(foulLaunch(swung(0.004, -0.4), "R")).kind).toBe("back");
  });

  it("uses what the engine says when it says it", () => {
    const launch = { speed: 31, angle: 40, spray: 60 };
    expect(foulLaunch({ ...bunted, launch }, "R")).toBe(launch);
  });
});

describe("followFoul", () => {
  it("lets nobody behind the net catch a ball that it stopped", () => {
    // A foul of a real game, which comes down in front of the first row.
    const points = [
      [0, 0.24, 0.84, -0.54],
      [10, 1.09, 2.07, 6.38],
      [20, 1.92, 2.95, 12.98],
      [28.75, 2.61, 3.44, 18.38],
      [35, 2.64, 3.48, 18.14],
      [45, 2.69, 3.23, 17.76],
      [55, 2.74, 2.59, 17.37],
      [65, 2.78, 1.56, 17],
      [76, 2.81, 0, 16.58],
    ];
    const path = { startTick: 0, points, lands: 28.75 } as unknown as BallPath;
    const plan = followFoul(path, { t0: 0, from: [0.24, 0.84, -0.54] });
    expect(plan.kind).toBe("back");
    expect(plan.net?.at[2]).toBeCloseTo(18.4, 1);
    const last = plan.flies![plan.flies!.length - 1];
    expect("to" in last && last.to[2]).toBeLessThan(17);
  });
});
