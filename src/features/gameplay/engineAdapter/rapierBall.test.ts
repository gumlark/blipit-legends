import {
  type BallPath,
  type BatPhysics,
  battedPath,
  fenceDistance,
  type Launch,
} from "@blipit/engine";
import { beforeAll, describe, expect, it } from "vitest";

import { loadGamePhysics } from "./physics";

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadGamePhysics();
});

const hit = (
  speed: number,
  angle: number,
  spray = 0,
  spin: Launch["spin"] = [0, 0, 0],
): Launch => ({
  speed,
  angle,
  spray,
  spin,
  origin: [0, 0.9, 0],
});
const rapier = (launch: Launch, onGround?: number) =>
  battedPath(launch, 0, undefined, physics, onGround);
const formulas = (launch: Launch) => battedPath(launch, 0);
const landing = (path: BallPath) => path.points.find(([tick]) => tick === path.lands)!;
const end = (path: BallPath) => path.points.at(-1)!;

describe("a batted ball that Rapier moves", () => {
  it.each([
    ["a home run", hit(47, 28, 0, [200, 0, 0]), "fence"],
    ["a fly to left", hit(40, 35, -20, [180, 0, 60]), undefined],
    ["a line drive", hit(42, 14, 12, [80, 0, 0]), undefined],
    ["a grounder", hit(36, -6, 25, [-60, 0, 0]), undefined],
    ["a foul into the seats", hit(38, 35, 65, [150, 0, 0]), "foul"],
    ["a popup behind the plate", hit(28, 62, 170, [200, 0, 0]), "foul"],
  ])("lands %s where the formulas for the air say, with the same call", (_, launch, how) => {
    const [ours, theirs] = [formulas(launch), rapier(launch)];
    expect(theirs.leaves?.how).toBe(how);
    expect(ours.leaves?.how).toBe(how);
    if (how) return;
    const [a, b] = [landing(ours), landing(theirs)];
    expect(Math.hypot(a[1] - b[1], a[3] - b[3])).toBeLessThan(1.2);
    expect(Math.abs(ours.lands - theirs.lands)).toBeLessThan(3);
  });

  it("never lets a ball sink into the ground or go through the fence", () => {
    for (let spray = -40; spray <= 40; spray += 10)
      for (const [speed, angle] of [
        [48, 8],
        [46, 16],
        [44, 20],
      ]) {
        const path = rapier(hit(speed, angle, spray, [120, 0, 0]));
        for (const [, x, y, z] of path.points) {
          expect(y).toBeGreaterThanOrEqual(0);
          if (!path.leaves)
            expect(Math.hypot(x, z)).toBeLessThan(
              fenceDistance((Math.atan2(x, -z) * 180) / Math.PI) + 0.1,
            );
        }
      }
  });

  it("comes back off the fence", () => {
    const path = rapier(hit(50, 18, 0, [120, 0, 0]));
    const deepest = Math.min(...path.points.map(([, , , z]) => z));
    expect(path.leaves).toBeNull();
    expect(deepest).toBeLessThan(-fenceDistance(0) + 0.6);
    expect(end(path)[3]).toBeGreaterThan(deepest + 3);
  });

  it("slides a hard grounder before it rolls, and stops it on the grass", () => {
    const path = rapier(hit(44, 2, 10, [0, 0, 0]));
    expect(path.leaves).toBeNull();
    const far = Math.hypot(end(path)[1], end(path)[3]);
    expect(far).toBeGreaterThan(60);
    expect(far).toBeLessThan(fenceDistance(10));
  });

  it("works out the start of a path first, and the same path when the rest is needed", () => {
    const launch = hit(38, 3, -15);
    const [start, whole] = [rapier(launch, 1), rapier(launch)];
    expect(start.goesOn).toBe(true);
    expect(whole).not.toHaveProperty("goesOn");
    expect(whole.points.length).toBeGreaterThan(start.points.length);
    expect(whole.points.slice(0, start.points.length)).toEqual(start.points);
  });
});
