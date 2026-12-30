import { describe, expect, it } from "vitest";

import type { Ballpark, Launch, Weather } from "../contract";
import { battedPath, TICKS } from "./ball";
import type { Vector } from "./batPhysics";
import { environmentImpact } from "./environment";
import { BAG_AT, FENCE_HEIGHT, fenceDistance, roomAt } from "./field";
import { add, dot, RADIUS } from "./impact";

const vec = (x: number, y: number, z: number): Vector => ({ x, y, z });
const zero = vec(0, 0, 0);
const fence = fenceDistance(0);
const testPark = (height: number, depth = fence): Ballpark => ({
  fence: [
    [-45, depth, height],
    [45, depth, height],
  ],
});
type Step = Parameters<typeof environmentImpact>[0];
const pass = (from: Vector, velocity: Vector, changes: Partial<Step> = {}) =>
  environmentImpact({
    from,
    to: add(from, velocity, 0.01),
    velocity,
    spin: zero,
    landed: false,
    ...changes,
  });
const crossWall = (height: number, changes: Partial<Step> = {}) =>
  pass(vec(0, height, -fence + 0.1), vec(0, 0, -20), changes);
const energy = ({ velocity, spin }: Pick<Step, "velocity" | "spin">) =>
  dot(velocity, velocity) + 0.4 * RADIUS * RADIUS * dot(spin, spin);

describe("first contact with a park", () => {
  it("distinguishes a direct home run from a fair hop over the same fence", () => {
    const direct = crossWall(4)!;
    const after = crossWall(4, { landed: true })!;
    expect(direct.how).toBe("fence");
    expect(after.how).toBe("bounce");
    expect(direct.fraction).toBeCloseTo(0.5, 6);
    expect(direct.position.z).toBeCloseTo(-fence, 6);
    expect(after.position).toEqual(direct.position);
  });

  it("judges clearance at the plane and catches a ball clipping the top", () => {
    const falling = pass(vec(0, FENCE_HEIGHT + 0.2, -fence + 0.1), vec(0, -29, -20))!;
    expect(falling.how).toBe("fence");
    expect(falling.position.y).toBeCloseTo(FENCE_HEIGHT + 0.055, 6);
    expect(crossWall(FENCE_HEIGHT + RADIUS / 2)?.how).toBe("fence");
    expect(crossWall(FENCE_HEIGHT)?.how).toBe("rebound");
    expect(crossWall(FENCE_HEIGHT - RADIUS / 2)?.how).toBe("rebound");
    expect(pass(vec(0, 4, -fence + 0.05), vec(0, 0, -3))).toBeNull();
  });

  it("finds ground before wall, or wall before ground, within the same tick", () => {
    const early = pass(vec(0, 0.01, -fence + 0.13), vec(0, -10, -20))!;
    const late = pass(vec(0, 0.09, -fence + 0.13), vec(0, -10, -20))!;
    expect(early.how).toBe("hop");
    expect(early.fraction).toBeCloseTo(0.1, 8);
    expect(late.how).toBe("rebound");
    expect(late.position.y).toBeGreaterThan(0);
    expect(roomAt([late.position.x, late.position.z])).toBeCloseTo(RADIUS, 6);
    expect(late.velocity.z).toBeCloseTo(7.6, 6);
    expect(pass(late.position, vec(0, 0, 10), { landed: true })).toBeNull();
  });

  it("keeps the line fair, foul first touch dead and a previously fair ball fair", () => {
    expect(pass(vec(40, 0.02, -40), vec(5, -8, -5))?.how).toBe("hop");
    expect(pass(vec(41, 0.02, -40), vec(5, -8, -5))?.how).toBe("foul");
    expect(pass(vec(0, 2, 18.4), vec(0, 0, 25))?.how).toBe("foul");
    expect(pass(vec(0, 0.6, 18.4), vec(0, 0, 25))?.how).toBe("foul");
    expect(pass(vec(0, 2, 18.4), vec(0, 0, 25), { landed: true })?.how).toBe("foul");
    expect(pass(vec(0, 2, 18.4), vec(0, 0, 25), { landed: true, fair: true })?.how).toBe("bounce");
    expect(pass(vec(0, 0, 18.4), vec(0, 0, 25), { landed: true, fair: true })?.how).toBe("rebound");
  });

  it("uses only explicit park samples, including their local surface normal", () => {
    expect(crossWall(3, { park: testPark(4) })?.how).toBe("rebound");
    expect(crossWall(3, { park: testPark(2) })?.how).toBe("fence");
    expect(crossWall(3, { park: testPark(2, fence + 5) })).toBeNull();
    const park: Ballpark = {
      fence: [
        [-45, 110, 4],
        [45, 130, 2],
      ],
    };
    const oblique = pass(vec(0, 1, -119.9), vec(0, 0, -25), { park })!;
    expect(oblique.how).toBe("rebound");
    expect(oblique.velocity.x).toBeGreaterThan(0);
    expect(oblique.velocity.z).toBeGreaterThan(0);
    expect(
      crossWall(3, {
        park: {
          fence: [
            [-45, -4, 2],
            [45, 0, 2],
          ],
        },
      })?.how,
    ).toBe("fence");
  });
});

describe("batted paths through different parks", () => {
  const weather: Weather = { wind: [0, 0], celsius: 22 };
  const base = { speed: 44, angle: 35, spray: 0 };
  const launch: Launch = { ...base, spin: [250, 0, 0] };

  it("traces the same launch as a two-base bounce, a carom or a home run", () => {
    const trace = (park?: Ballpark) => battedPath(launch, 100, { ...weather, park });
    const two = trace();
    expect(two.leaves?.how).toBe("bounce");
    expect(two.leaves!.tick).toBeGreaterThan(two.startTick + two.lands);
    expect(two.points.at(-1)![2]).toBeGreaterThan(FENCE_HEIGHT);
    const carom = trace(testPark(6));
    expect(carom.lands).toBeCloseTo(two.lands, 6);
    expect(carom.leaves).toBeNull();
    expect(Math.min(...carom.points.map((p) => p[3]))).toBeCloseTo(-fence + RADIUS, 3);
    expect(carom.points.at(-1)![3]).toBeGreaterThan(-fence + 1);
    const homeRun = trace(testPark(FENCE_HEIGHT, 110));
    expect(homeRun.leaves?.how).toBe("fence");
    expect(homeRun.leaves!.tick).toBeLessThan(homeRun.startTick + homeRun.lands);
    expect(trace()).toEqual(two);
  });

  it("publishes physical spin at release, first hop and wall impact using relative ticks", () => {
    const two = battedPath(launch, 100, weather);
    const tall = battedPath(launch, 100, { ...weather, park: testPark(6) });
    expect(two.spins).toHaveLength(2);
    expect(two.spins![0]).toEqual([0, 250, 0, 0]);
    expect(two.spins![1]![0]).toBe(two.lands);
    expect(two.spins![1]![1]).toBeLessThan(0);
    expect(tall.spins!.slice(0, 2)).toEqual(two.spins);
    const carom = tall.spins![2]!;
    expect(carom[1]).not.toBe(two.spins![1]![1]);
    expect(tall.points.find(([tick]) => tick === carom[0])![3]).toBeCloseTo(-fence + RADIUS, 3);
    const homeRun = battedPath(launch, 100, { ...weather, park: testPark(FENCE_HEIGHT, 110) });
    expect(homeRun.spins).toEqual([[0, 250, 0, 0]]);
    expect(battedPath(base, 100, weather)).not.toHaveProperty("spins");
  });

  it.each([-1, 1])("waits for a grounder to pass the bag or settle on side %i", (side) => {
    const path = (spray: number, spin: number, speed = 35) =>
      battedPath(
        { speed, angle: -5, spray: spray * side, spin: [0, spin * side, 0], origin: [0, 0.8, 0] },
        100,
        weather,
      );
    const out = path(44, -200);
    expect(out.leaves?.how).toBe("foul");
    expect(out.leaves!.tick).toBeGreaterThan(120);
    const back = path(46, 200);
    expect(back.leaves).toBeNull();
    expect(path(65, 0, 5).leaves?.how).toBe("foul");
    expect(path(25, 0, 5).leaves).toBeNull();
  });

  it("follows the rolling direction and speed until the ball stops", () => {
    const path = battedPath({ speed: 35, angle: -10, spray: 12, spin: [120, 0, 15] }, 80, weather);
    const spins = path.spins!;
    expect(spins.every(([t], i) => i === 0 || spins[i - 1]![0] < t)).toBe(true);
    expect(spins.at(-1)).toEqual([path.points.at(-1)![0], 0, 0, 0]);
    const [t, wx, wy, wz] = spins.at(-5)!;
    const i = path.points.findIndex(([tick]) => tick === t);
    const [, x, height, z] = path.points[i]!;
    const [next, x1, , z1] = path.points[i + 1]!;
    expect(height).toBe(0);
    expect(wy).toBe(0);
    const seconds = (next - t) / TICKS;
    // The ball loses a little speed in this interval as it rolls.
    expect(Math.abs(wx * RADIUS - (z1 - z) / seconds)).toBeLessThan(0.3);
    expect(Math.abs(-wz * RADIUS - (x1 - x) / seconds)).toBeLessThan(0.3);
  });

  it("keeps foul flies dead and honors only valid explicit fences for old launches", () => {
    for (const spray of [-56, 56]) {
      expect(battedPath({ ...launch, spray }, 100, weather).leaves?.how).toBe("foul");
    }
    const original = battedPath(base, 100, weather);
    expect(original.leaves).toBeNull();
    expect(battedPath(base, 100, { ...weather, park: testPark(2, -1) })).toEqual(original);
    expect(battedPath(base, 100, { ...weather, park: testPark(2, 101) }).leaves?.how).toBe("fence");
  });
});

describe("surface impulses", () => {
  it("transfers spin through slip without creating mechanical energy", () => {
    const velocity = vec(0, -18, -10);
    const from = vec(0, 0.09, -75);
    const park = { ground: { restitution: 0.4, friction: 0.4 } };
    const one = pass(from, velocity, { spin: vec(250, 0, 0), park })!;
    const two = pass(from, velocity, { spin: vec(-250, 0, 0), park })!;
    expect(one.velocity.z).toBeGreaterThan(two.velocity.z);
    expect(one.spin.x).toBeLessThan(250);
    expect(two.spin.x).toBeLessThan(-250);
    expect(energy(one)).toBeLessThan(energy({ velocity, spin: vec(250, 0, 0) }));
    expect(energy(two)).toBeLessThan(energy({ velocity, spin: vec(-250, 0, 0) }));
    expect(pass(from, velocity, { spin: vec(250, 0, 0), park })).toEqual(one);
  });

  it("matches the reference pace on grass and soil without treating it as normal restitution", () => {
    const incoming = vec(0, -18, -18 * Math.sqrt(3));
    const pace = (z: number) => {
      const { velocity, spin } = pass(vec(0, 0.09, z), incoming)!;
      expect(velocity.z).toBeCloseTo(spin.x * RADIUS);
      return Math.sqrt(dot(velocity, velocity) / dot(incoming, incoming));
    };
    expect(pace(-72)).toBeCloseTo(0.378, 6);
    expect(pace(-1)).toBeCloseTo(0.537, 6);
  });

  it("reduces deformation losses on slow secondary hops while retaining grip", () => {
    const velocity = vec(0, -3, -3 * Math.sqrt(3));
    const slow = pass(vec(0, 0.015, -75), velocity, { landed: true })!;
    expect(slow.velocity.z).toBeCloseTo(slow.spin.x * RADIUS);
    const pace = Math.sqrt(dot(slow.velocity, slow.velocity) / dot(velocity, velocity));
    expect(pace).toBeGreaterThan(0.378);
    expect(energy(slow)).toBeLessThan(energy({ velocity, spin: zero }));
  });

  it("uses the playing surface and a supplied warning track only at the contact site", () => {
    const down = vec(0, -10, 0);
    const hit = (x: number, z: number, park?: Ballpark) =>
      pass(vec(x, 0.05, z), down, { park })!.velocity.y;
    expect(hit(0, -60)).toBeCloseTo(4);
    expect(hit(...BAG_AT[2])).toBeCloseTo(5.5);
    expect(hit(...BAG_AT[3])).toBeCloseTo(5.5);
    const park = {
      warningTrackWidth: 4,
      ground: { restitution: 0.3, friction: 0.4 },
      dirt: { restitution: 0.5, friction: 0.4 },
    };
    expect(hit(0, -fence + 3, park)).toBeCloseTo(5);
    expect(hit(0, -fence + 5, park)).toBeCloseTo(3);
    expect(hit(0, -fence + 5, { ground: { restitution: 2, friction: -1 } })).toBeCloseTo(4);
  });

  it("preserves tangential velocity and spin on a smooth wall and settles small hops", () => {
    const spin = vec(15, 25, 10);
    const smooth = pass(vec(0, 1, -fence + 0.1), vec(0, 3, -25), {
      spin,
      park: { wall: { restitution: 0.5, friction: 0 } },
    })!;
    expect(smooth.velocity.y).toBeCloseTo(3);
    expect(smooth.velocity.z).toBeCloseTo(12.5);
    expect(smooth.spin).toEqual(spin);
    const low = pass(vec(0, 0.005, -65), vec(0, -1, -10))!;
    expect(low.velocity.y).toBe(0);
    expect(pass(low.position, low.velocity, { landed: true })).toBeNull();
    expect(pass(low.position, vec(0, 2, -3), { landed: true })).toBeNull();
  });
});

// Inning one, pitch 21 of review-1. Hold exit velocity, direction and spin
// fixed so only the field and air can change this result.
it("changes the same drive from a homer to a carom or a first bounce with wind and right-field geometry", () => {
  const drive: Launch = {
    speed: 44.98,
    angle: 23.4,
    spray: 2.93,
    origin: [0.2427, 0.4695, -0.653],
    spin: [212.44, -227.54, 191.7],
  };
  const right = (height: number): Ballpark => ({
    fence: [
      [-45, 102, 3],
      [0, 122, 2.6],
      [20, 108, height],
      [45, 96, height],
    ],
  });
  const deep: Ballpark = {
    fence: [
      [-45, 102, 3],
      [0, 128, 2.6],
      [20, 127, 2.6],
      [45, 105, 3],
    ],
  };
  const outcome = (park: Ballpark, towardHomeMph = 0) => {
    const path = battedPath(drive, 0, { park, celsius: 22.2, wind: [0, towardHomeMph * 0.44704] });
    if (path.leaves?.how === "fence") return "home run";
    const first = path.points.find(([tick]) => tick >= path.lands - 1e-6)!;
    return first[2] > 0 ? "wall" : "ground";
  };
  expect(outcome(right(2.6))).toBe("home run");
  expect(outcome(right(13))).toBe("wall");
  expect(outcome(deep)).toBe("ground");
  expect(outcome(right(13), -10)).toBe("home run");
  expect(outcome(deep, -10)).toBe("wall");
  expect(outcome(right(2.6), 10)).toBe("wall");
});
