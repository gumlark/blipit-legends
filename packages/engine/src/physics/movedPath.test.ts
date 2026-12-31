import { describe, expect, it } from "vitest";

import type { Ballpark, Launch } from "../contract";
import { battedPath, TICKS } from "./ball";
import { baseball, placeOf } from "./ballpark";
import type { BallMoment, BatPhysics } from "./batPhysics";
import { FENCE_HEIGHT, fenceDistance, roomAt } from "./field";
import { RADIUS } from "./impact";

const launch: Launch = { speed: 40, angle: 20, spray: 0, spin: [100, 0, 0], origin: [0, 1, 0] };
type Told = [seconds: number, x: number, up: number, z: number, touch?: string];

/** Physics that tells of these moments, whatever was hit. */
const telling = (moments: Told[]): { physics: BatPhysics; told: () => number } => {
  let told = 0;
  const flyBall: NonNullable<BatPhysics["flyBall"]> = (_, see) => {
    for (const [seconds, x, up, z, touch = null] of moments) {
      told++;
      const position = { x, y: up + RADIUS, z };
      if (
        see({
          seconds,
          position,
          spin: { x: 9, y: 0, z: 0 },
          down: up === 0,
          touch: touch ? { id: touch, kind: touch } : null,
        })
      )
        return;
    }
  };
  return { physics: { flyBall, sweepSphereCapsule: () => ({ status: "miss" }) }, told: () => told };
};
const pathOf = (moments: Told[], startTick = 0, onGround?: number) =>
  battedPath(launch, startTick, undefined, telling(moments).physics, { onGround });

const fence = fenceDistance(0);

describe("the rules for a ball that the physics moves", () => {
  it("starts where the bat met it and hands on speed and spin", () => {
    let start: Parameters<NonNullable<BatPhysics["flyBall"]>>[0] | undefined;
    battedPath(launch, 0, undefined, {
      flyBall: (ball) => void (start = ball),
      sweepSphereCapsule: () => ({ status: "miss" }),
    });
    expect(start).toMatchObject({ position: { x: 0, y: 1, z: 0 }, spin: { x: 100, y: 0, z: 0 } });
    expect(start!.velocity.z).toBeLessThan(-30);
    expect(start!.velocity.y).toBeCloseTo(40 * Math.sin((20 * Math.PI) / 180), 5);
  });

  it("keeps every fifth tick and every touch", () => {
    const path = pathOf([
      [0.02, 0, 1, -1],
      [0.1, 0, 2, -4],
      [0.13, 0, 0, -30, "ground"],
      [0.14, 0, 0.1, -31],
      [0.2, 0, 1, -32],
    ]);
    expect(path.points.map(([tick]) => tick)).toEqual([0, 5, 6.5, 10]);
    expect(path.lands).toBe(6.5);
    expect(path.spins!.map(([tick]) => tick)).toEqual([0, 6.5]);
    expect(path.leaves).toBeNull();
  });

  it("calls a home run, two bases after a hop, and no home run beside the pole", () => {
    const over = (before: Told[], x = 0): Told[] => [
      ...before,
      [3, x, 2, -fence - 1],
      [3.2, x, 0, -fence - 3, "ground"],
    ];
    expect(pathOf(over([])).leaves).toEqual({ tick: 150, how: "fence" });
    expect(pathOf(over([[2, 0, 0, -90, "ground"]])).leaves!.how).toBe("bounce");
    const wide = 200;
    expect(pathOf([[3, wide, 5, -20]]).leaves!.how).toBe("foul");
  });

  it("calls a ball off a foul pole fair, and gone if it struck above the wall", () => {
    const at = fenceDistance(45) * Math.SQRT1_2;
    // On the foul side of the steel, and down in foul ground.
    const off = (up: number, before: Told[] = []) =>
      pathOf([...before, [3, at + 0.1, up, -at + 0.1, "pole"], [5, at - 3, 0, -at + 6, "ground"]])
        .leaves;
    expect(off(FENCE_HEIGHT + 0.1)).toEqual({ tick: 150, how: "fence" });
    expect(off(FENCE_HEIGHT + 0.1, [[2, 50, 0, -60, "ground"]])).toEqual({ tick: 150, how: "bounce" }); // prettier-ignore
    expect(off(1)).toBeNull();
    // It was foul before it got there.
    expect(off(9, [[2, 70, 0, -60, "ground"]])!.how).toBe("foul");
  });

  it("lets a ball over the fence fly on until it touches something that keeps it", () => {
    const over: Told[] = [[3, 0, 9, -fence - 1]];
    const ends = (moments: Told[]) => pathOf([...over, ...moments]).points.at(-1)![0] / TICKS;
    for (const kind of ["seats", "roof", "board", "darkWall", "dugout"])
      expect(
        ends([
          [3.2, 0, 4, -fence - 3, kind],
          [3.4, 0, 3, -fence - 2],
        ]),
      ).toBe(3.2);
    // Off the hill it may bounce on, for two seconds.
    const bounces = Array.from(
      { length: 40 },
      (_, i): Told => [3.2 + i * 0.1, i, 1 + (i % 2), -fence - 3, i ? undefined : "hill"],
    );
    expect(ends(bounces)).toBeCloseTo(5.3, 5);
  });

  it("gives two bases when a fair ball stays on top of the wall", () => {
    const lying = Array.from(
      { length: 20 },
      (_, i): Told => [3 + i * 0.1, 0, FENCE_HEIGHT, -fence - 0.1, i ? undefined : "wall"],
    );
    const path = pathOf(lying);
    expect(path.leaves!.how).toBe("bounce");
    expect(path.points.at(-1)![0] / TICKS).toBeLessThan(3.6);
  });

  it("calls a ball fair that strikes a base, wherever it goes from there", () => {
    const roller: Told[] = [
      [0.5, 14, 0, -14.1, "ground"],
      [1, 19.3, 0.02, -19.28, "base"],
      [1.5, 24, 0, -20, "ground"],
      [2, 26, 0, -20],
    ];
    expect(pathOf(roller).leaves).toBeNull();
    const wide = roller.map(([seconds, x, up, z]): Told => [seconds, x, up, z]);
    wide[0]![4] = "ground";
    expect(pathOf(wide).leaves!.how).toBe("foul");
  });

  it("gives two bases for a ball that hops off a base and over the fence", () => {
    const path = pathOf([
      [0.5, 0, 0.1, -38.8, "base"],
      [3, 0, 2, -fence - 1],
      [3.2, 0, 0, -fence - 3, "ground"],
    ]);
    expect(path.leaves!.how).toBe("bounce");
    expect(path.lands).toBe(25);
  });

  it("goes on until a ball over the fence is down", () => {
    const { physics, told } = telling([
      [3, 0, 9, -fence - 1],
      [3.1, 0, 5, -fence - 2],
      [3.2, 0, 0, -fence - 3, "ground"],
      [3.3, 0, 1, -fence - 4],
    ]);
    battedPath(launch, 0, undefined, physics);
    expect(told()).toBe(3);
  });

  it("judges fair or foul where it lands behind the bases, and at the base before them", () => {
    const deepFoul = pathOf([[2, 60, 0, -50, "ground"]], 100);
    expect(deepFoul.leaves).toEqual({ tick: 200, how: "foul" });
    const deepFair = pathOf([
      [2, 30, 0, -35, "ground"],
      [3, 36, 0, -34],
    ]);
    expect(deepFair.leaves).toBeNull();
    // It hops foul, but is over fair ground as it passes first.
    const comesBack = pathOf([
      [0.5, 12, 0, -10, "ground"],
      [1, 18, 1, -18.5],
      [1.5, 26, 0, -24],
    ]);
    expect(comesBack.leaves).toBeNull();
    const goesFoul = pathOf([
      [0.5, 10, 0, -12, "ground"],
      [1.5, 24, 0, -18],
    ]);
    expect(goesFoul.leaves).toMatchObject({ how: "foul" });
  });

  it("calls a ball foul that stops in foul ground, off the backstop too", () => {
    expect(pathOf([[1, 5, 0, -2, "ground"]]).leaves!.how).toBe("foul");
    const off = pathOf([
      [1, 0, 2, 18.4, "wall"],
      [2, 0, 0, 5, "ground"],
    ]);
    expect(off.leaves!.how).toBe("foul");
    expect(off.lands).toBe(50);
  });

  it("stays in play off the fence", () => {
    const path = pathOf([
      [3, 0, FENCE_HEIGHT / 2, -fence + 0.05, "wall"],
      [4, 0, 0, -fence + 9, "ground"],
    ]);
    expect(path).toMatchObject({ lands: 3 * TICKS, leaves: null });
  });

  it("can end early, says so, and calls nothing foul that still rolls", () => {
    const moments: Told[] = [
      [0.5, 5, 0, -2, "ground"],
      [1, 6, 0, -4],
      [2, 7, 0, -9],
      [3, 8, 0, -12],
    ];
    const early = pathOf(moments, 0, 1);
    expect(early.goesOn).toBe(true);
    expect(early.points.at(-1)![0]).toBe(100);
    expect(early.leaves).toBeNull();
    const whole = pathOf(moments);
    expect(whole).not.toHaveProperty("goesOn");
    expect(whole.points.slice(0, early.points.length)).toEqual(early.points);
  });

  it("needs a measured spin", () => {
    const { spin: _, ...old } = launch;
    const { physics, told } = telling([[1, 0, 0, -9, "ground"]]);
    expect(battedPath(old, 0, undefined, physics)).toEqual(battedPath(old, 0));
    expect(told()).toBe(0);
  });
});

/** The middle of each upright piece of the outfield wall, and the way that leads out of the park. */
const outfield = (park?: Ballpark) =>
  placeOf(park).things.flatMap(({ id, kind, pose, parts: [part] }) => {
    if (kind !== "wall" || !/^wall (center|left|right)( left| right)? \d/.test(id)) return [];
    if (part!.shape.kind !== "box" || !pose?.turn) return [];
    const { half } = part!.shape;
    const { y, w } = pose.turn;
    const out: [number, number] = [2 * y * w, 1 - 2 * y * y];
    const { x, z } = pose.position;
    const face: [number, number] = [x - out[0] * half.z, z - out[1] * half.z];
    return [{ face, out, height: 2 * half.y, surface: part!.surface }];
  });

describe("the ballpark as shapes", () => {
  it("has the outfield wall where the engine's field ends, open toward the field", () => {
    const faces = outfield();
    expect(faces.length).toBeGreaterThan(20);
    for (const { face, out, height } of faces) {
      expect(Math.abs(roomAt(face)), `${face}`).toBeLessThan(0.06);
      expect(out[0] * face[0] + out[1] * face[1]).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
    }
  });

  it("follows another park's fence, wall and ground, once for each park", () => {
    const soft = { restitution: 0.2, friction: 0.3, pace: 0.4 };
    const park = {
      fence: [
        [-45, 95, 5],
        [0, 130, 8],
        [45, 95, 5],
      ] as [number, number, number][],
      ground: soft,
    };
    const place = placeOf(park);
    expect(placeOf(park)).toBe(place);
    expect(place.surfaceAt(0, -80)).toEqual({ bounce: 0.2, grip: 0.3, pace: 0.4 });
    const deepest = Math.min(...outfield(park).map(({ face }) => face[1]));
    expect(deepest).toBeLessThan(-128);
    expect(placeOf({ fence: [] })).toBe(placeOf());
  });

  it.each([80, 130, 400])("puts the wall of any park where its fence is, %i m out", (metres) => {
    const park = {
      fence: [
        [-45, metres, 3],
        [45, metres, 3],
      ] as [number, number, number][],
    };
    const ahead = outfield(park).filter(({ face: [x, z] }) => -z >= Math.abs(x));
    expect(ahead.length).toBeGreaterThan(10);
    for (const { face } of ahead)
      expect(Math.abs(Math.hypot(...face) - metres), `${face}`).toBeLessThan(0.06);
  });

  it("knows grass from dirt", () => {
    const { surfaceAt } = placeOf();
    expect(surfaceAt(0, -80)).not.toEqual(surfaceAt(20, -20));
  });

  it("pulls the ball down, brakes it, and lets spin and wind carry it", () => {
    const still = { x: 0, y: 0, z: 0 };
    expect(baseball().pull(still, 1, still).y).toBeCloseTo(-9.81, 1);
    const flying = { x: 0, y: 0, z: -40 };
    const plain = baseball().pull(flying, 1, still);
    expect(plain.z).toBeGreaterThan(3);
    expect(baseball().pull(flying, 1, { x: 200, y: 0, z: 0 }).y).toBeGreaterThan(plain.y + 1);
    const windy = baseball({ celsius: 22, wind: [0, -8] } as never).pull(flying, 10, still);
    expect(windy.z).toBeLessThan(plain.z);
  });
});
