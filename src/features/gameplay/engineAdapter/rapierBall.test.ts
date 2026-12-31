import {
  type BallPath,
  type BatPhysics,
  battedPath,
  fenceDistance,
  type Launch,
  placeOf,
  type Thing,
} from "@blipit/engine";
import { BAG_HALF, BAG_HEIGHT, bagInset, BASES } from "@blipit/scene3d/field/geometry";
import { beforeAll, describe, expect, it } from "vitest";

import { loadGamePhysics } from "./physics";

/** The middle of first base. */
const first = [BASES[0][0] + bagInset(1), BASES[0][1]] as const;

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
  battedPath(launch, 0, undefined, physics, { onGround });
const formulas = (launch: Launch) => battedPath(launch, 0);
const landing = (path: BallPath) => path.points.find(([tick]) => tick === path.lands)!;
const end = (path: BallPath) => path.points.at(-1)!;

/** A mask in the way that is gone after so many seconds. */
const maskUntil = (until: number): Thing => ({
  id: "catcher:mask",
  kind: "mask",
  pose: { position: { x: 0, y: 1, z: 1.54 } },
  parts: [
    {
      shape: { kind: "box", half: { x: 0.2, y: 0.6, z: 0.1 } },
      surface: { bounce: 0.25, grip: 0.3 },
    },
  ],
  until,
});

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

  it("comes off the pitcher and is still in flight, and goes past where nobody stands", () => {
    const liner = hit(45, 3, -2.4);
    const pitcher = { throws: "R", heightCm: 188 } as const;
    const [off, past] = [
      battedPath(liner, 0, undefined, physics, { pitcher }),
      battedPath(liner, 0, undefined, physics),
    ];
    expect(past.strikes).toBeUndefined();
    const [first] = off.strikes!;
    expect(first!.id).toMatch(/^pitcher:/);
    expect(first!.tick).toBeGreaterThan(17);
    expect(first!.tick).toBeLessThan(23);
    expect(off.lands).toBeGreaterThan(first!.tick);
    expect(Math.hypot(end(off)[1], end(off)[3])).toBeLessThan(35);
    expect(Math.hypot(end(past)[1], end(past)[3])).toBeGreaterThan(50);
  });

  it("works out the start of a path first, and the same path when the rest is needed", () => {
    const launch = hit(38, 3, -15);
    const [start, whole] = [rapier(launch, 1), rapier(launch)];
    expect(start.goesOn).toBe(true);
    expect(whole).not.toHaveProperty("goesOn");
    expect(whole.points.length).toBeGreaterThan(start.points.length);
    expect(whole.points.slice(0, start.points.length)).toEqual(start.points);
  });

  /** Rolls or skips a ball at a spot from a few meters away. */
  const at = ([x, z]: readonly [number, number], from: [number, number], speed: number) => {
    const spray = (Math.atan2(x - from[0], -(z - from[1])) * 180) / Math.PI;
    return rapier({ speed, angle: 0, spray, spin: [0, 0, 0], origin: [from[0], 0.0368, from[1]] });
  };

  it("bounces off a base, and calls that fair on its way to foul ground", () => {
    const middle: [number, number] = [first[0], first[1]];
    const path = at(middle, [first[0] - 6, first[1] + 6.4], 25);
    expect(path.leaves).toBeNull();
    // A fast one comes back off its side.
    const farthest = Math.max(...path.points.map(([, x]) => x));
    expect(farthest).toBeLessThan(first[0]);
    expect(end(path)[1]).toBeLessThan(farthest - 2);
    // One that rolls by then climbs its side, and hops higher than the base.
    const slower = at(middle, [first[0] - 6, first[1] + 6.4], 15);
    expect(slower.leaves).toBeNull();
    expect(Math.max(...slower.points.map(([, , y]) => y))).toBeGreaterThan(0.064);
    const missed = at([middle[0] + 1, middle[1] + 0.2], [first[0] - 6, first[1] + 6.4], 25);
    expect(missed.leaves?.how).toBe("foul");
  });

  it("has every base where it is drawn, and as big", () => {
    const bases = placeOf().things.filter(({ kind }) => kind === "base");
    expect(bases.map(({ id }) => id)).toEqual(["base 1", "base 2", "base 3"]);
    bases.forEach(({ pose, parts }, i) => {
      const [x, z] = BASES[i];
      expect(pose!.position.x).toBeCloseTo(x + bagInset(i + 1), 3);
      expect(pose!.position.z).toBeCloseTo(z, 3);
      expect(parts[0].shape).toMatchObject({
        half: { x: BAG_HALF, y: BAG_HEIGHT / 2, z: BAG_HALF },
      });
    });
  });

  /** Straight back, a little up. */
  const nicked = hit(36, 2, 180);

  it("comes back off the catcher's mask after a foul tip", () => {
    const path = rapier(nicked);
    expect(path.strikes?.[0]).toMatchObject({ kind: "mask", id: "catcher:mask" });
    expect(path.leaves?.how).toBe("foul");
    const deepest = Math.max(...path.points.map(([, , , z]) => z));
    expect(deepest).toBeLessThan(1.6);
    expect(end(path)[3]).toBeLessThan(deepest - 0.5);
  });

  it("finds no mask there once the catcher has got up, or when nobody is there", () => {
    const seen = (seconds: number, people?: readonly Thing[]) => {
      const kinds = new Set<string>();
      const mask = maskUntil(seconds);
      physics.flyBall!(
        {
          position: { x: 0, y: 0.9, z: 0 },
          velocity: { x: 0, y: 3, z: 2.4 },
          spin: { x: 0, y: 0, z: 0 },
          people: people ?? [mask],
        },
        ({ touch }) => {
          if (touch) kinds.add(touch.kind);
          return kinds.has("ground");
        },
      );
      return [...kinds];
    };
    expect(seen(5)).toEqual(["mask", "ground"]);
    expect(seen(0.2)).toEqual(["ground"]);
    expect(seen(5, [])).toEqual(["ground"]);
  });
});
