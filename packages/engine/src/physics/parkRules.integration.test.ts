import { flyBall } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import type { Ballpark, Launch } from "../contract";
import { battedPath, TICKS } from "./ball";
import { baseball, placeOf } from "./ballpark";
import type { BatPhysics } from "./batPhysics";
import { RADIUS } from "./impact";
import { velocityOf } from "./spinningPath";

/** Rapier's ball in the engine's park, and what it touched besides the ground. */
const rapier = () => {
  const touched: string[] = [];
  const physics: BatPhysics = {
    flyBall: ({ weather, ...start }, see) =>
      flyBall(R, baseball(weather), start, placeOf(weather?.park), (moment) => {
        if (moment.touch && moment.touch.kind !== "ground") touched.push(moment.touch.kind);
        return see(moment);
      }),
    sweepSphereCapsule: () => ({ status: "miss" }),
  };
  return { physics, touched };
};
const hit = (launch: Partial<Launch>, park?: Ballpark) => {
  const { physics, touched } = rapier();
  const whole = {
    speed: 40,
    angle: 20,
    spray: 0,
    spin: [150, 0, 0],
    origin: [0, 1, 0],
    ...launch,
  };
  const path = battedPath(whole as Launch, 0, { wind: [0, 0], celsius: 22.2, park }, physics);
  return { path, touched, seconds: path.points.at(-1)![0] / TICKS };
};

beforeAll(() => R.init());

describe("the rules in a park of solid things", () => {
  it("calls a home run over center field, off the hill or the dark wall behind it", () => {
    const { path, touched } = hit({ speed: 49, angle: 28 });
    expect(path.leaves!.how).toBe("fence");
    expect(["hill", "darkWall"]).toContain(touched[0]);
  });

  it("calls a foul into the net, and lets it drop", () => {
    const { path, touched, seconds } = hit({ speed: 40, angle: 12, spray: 165 });
    expect(path.leaves!.how).toBe("foul");
    expect(touched[0]).toBe("net");
    expect(seconds).toBeLessThan(6);
  });

  it.each([1, -1])("calls a home run off either foul pole, wherever it goes from there", (side) => {
    const off = (spray: number, speed = 43) => {
      const { path, touched } = hit({ speed, angle: 22, spray: side * spray, spin: [180, 0, 0] });
      const [, x, , z] = path.points.at(-1)!;
      return { how: path.leaves?.how, touched: touched[0], fair: -z - Math.abs(x), path };
    };
    // Off the fair and the foul side of the steel, and off the screen beside it.
    for (const spray of [43.29, 43.335, 43.2])
      expect(off(spray)).toMatchObject({ how: "fence", touched: "pole" });
    expect(off(43.29).fair).toBeGreaterThan(0);
    expect(off(43.335).fair).toBeLessThan(0);
    // It bounces on where everybody sees it.
    const { path } = off(43.29);
    expect(path.points.at(-1)![0] - path.leaves!.tick).toBeGreaterThan(TICKS);
    // Low on the pole, in front of the wall, it is a ball off the wall.
    expect(off(43.425, 42)).toMatchObject({ how: undefined, touched: "pole" });
  });

  it("brakes every ball that rolls, and lets none sink into the ground", () => {
    const deep: string[] = [];
    for (let i = 0; i < 40; i++) {
      const launch = { speed: 41 + (i % 7), angle: 21 + (i % 5) * 2, spray: 41.3 + i * 0.05 };
      const start = { position: { x: 0, y: 1, z: 0 }, velocity: velocityOf(launch), spin: { x: 180, y: 0, z: 0 } }; // prettier-ignore
      let since: number | null = null;
      flyBall(R, baseball(), start, placeOf(), ({ seconds, position }) => {
        since = position.y < RADIUS - 0.002 ? (since ?? seconds) : null;
        const long = since !== null && seconds - since > 0.1;
        if (long) deep.push(`${JSON.stringify(launch)}: at ${seconds}`);
        return long || seconds > 9;
      });
    }
    expect(deep).toEqual([]);
  });

  it("ends every ball in reasonable time, wherever it goes", () => {
    const long: string[] = [];
    for (let i = 0; i < 150; i++) {
      const launch = {
        speed: 25 + ((i * 11) % 28),
        angle: 4 + ((i * 13) % 52),
        spray: i * 2.4 - 180,
      };
      const { seconds } = hit(launch);
      if (seconds > 20) long.push(`${JSON.stringify(launch)}: ${seconds}`);
    }
    expect(long).toEqual([]);
  });

  it("takes the padding from the park", () => {
    // On the fly against it, so that it comes off fast.
    const back = (restitution: number) => {
      const { path, touched } = hit(
        { speed: 46, angle: 19, spray: 22 },
        { wall: { restitution, friction: 0.4 } },
      );
      expect(touched).toContain("wall");
      const [, x, , z] = path.points.at(-1)!;
      return Math.hypot(x, z);
    };
    expect(back(0.1)).toBeGreaterThan(back(0.6) + 2);
  });
});
