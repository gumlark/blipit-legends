import "fake-indexeddb/auto";

import {
  type BallNow,
  type FlyPast,
  headAtPitch,
  HEADGEAR_SURFACES,
  headgearAtPitch,
  type Launch,
  strikesHead,
} from "@blipit/engine";
import { type Ball, flyBall } from "@blipit/physics";
import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { loadGamePhysics } from "./physics";
import { practiceGame } from "./practice";

type Vector = BallNow["position"];
/** Without any air, so that every change of speed comes from a blow. */
const BALL: Ball = {
  radius: 0.0368,
  mass: 0.145,
  bounce: 1,
  grip: 1,
  pull: () => ({ x: 0, y: -9.81, z: 0 }),
};
const PLACE = { surfaceAt: () => ({ bounce: 0.5, grip: 0.4 }), roll: 4, things: [] };
const fly: FlyPast = (ball, movers, see) => flyBall(RAPIER, BALL, ball, PLACE, see, movers);

const v = (x: number, y: number, z: number): Vector => ({ x, y, z });
const speedOf = ({ x, y, z }: Vector) => Math.hypot(x, y, z);
/** Straight at a spot, `far` metres before it. */
const at = (spot: Vector, way: Vector, speed: number, far = 1.2): BallNow => {
  const k = 1 / speedOf(way);
  return {
    position: v(spot.x - far * k * way.x, spot.y - far * k * way.y, spot.z - far * k * way.z),
    velocity: v(way.x * k * speed, way.y * k * speed, way.z * k * speed),
    spin: v(0, 0, 0),
  };
};
const offTheBat = (launch: Launch): BallNow => {
  const [angle, spray] = [launch.angle, launch.spray].map((degrees) => (degrees * Math.PI) / 180);
  const across = launch.speed * Math.cos(angle);
  return {
    position: v(...launch.origin!),
    velocity: v(
      across * Math.sin(spray),
      launch.speed * Math.sin(angle),
      -across * Math.cos(spray),
    ),
    spin: v(...(launch.spin ?? [0, 0, 0])),
  };
};
const BEHIND = headgearAtPitch([{ who: "catcher" }, { who: "umpire" }]);

beforeAll(() => RAPIER.init());

it("comes back off the catcher's mask, slower", () => {
  const { position } = headAtPitch({ who: "catcher" });
  const hit = strikesHead(fly, at(v(position.x, position.y, position.z), v(0, 0, 1), 38), BEHIND)!;
  expect(hit).toMatchObject({ who: "catcher", kind: "mask" });
  expect(hit.speed).toBeCloseTo(38, 0);
  expect(hit.after.velocity.z).toBeLessThan(-3);
  const share = speedOf(hit.after.velocity) / hit.speed;
  expect(share).toBeGreaterThan(0.5 * HEADGEAR_SURFACES.mask.bounce);
  expect(share).toBeLessThan(0.6);
});

it("meets the forehead of the catcher's helmet, and passes just over it", () => {
  const { position } = headAtPitch({ who: "catcher" });
  const passing = (over: number) =>
    strikesHead(fly, at(v(0, position.y + over, position.z), v(0, 0, 1), 38, 1), BEHIND);
  // Drawn 19 mm higher than the one before, so this one used to go by.
  const hit = passing(0.238);
  expect(hit).toMatchObject({ who: "catcher", kind: "mask" });
  expect(hit!.after.velocity.y).toBeGreaterThan(0);
  expect(passing(0.258)?.who).not.toBe("catcher");
});

it("goes on to the umpire's mask when it misses the catcher", () => {
  const { position } = headAtPitch({ who: "umpire" });
  expect(strikesHead(fly, at(position, v(0, 0, 1), 36, 2.8), BEHIND)).toMatchObject({
    who: "umpire",
    kind: "mask",
  });
  expect(strikesHead(fly, at(v(1.2, 1.2, 2), v(0, 0, 1), 36), BEHIND)).toBeNull();
});

it("never lets a ball through, whenever and wherever it arrives", () => {
  const { position } = headAtPitch({ who: "catcher" });
  for (const speed of [15, 30, 45, 55])
    for (let i = 0; i < 40; i++) {
      const spot = v(((i % 5) - 2) * 0.02, position.y + 0.03 + ((i % 4) - 1) * 0.02, position.z);
      const hit = strikesHead(fly, at(spot, v(0, 0, 1), speed, 1 + i * 0.0137), BEHIND);
      expect(hit, `${speed} m/s, ${i}`).toMatchObject({ who: "catcher" });
      expect(hit!.after.position.z).toBeLessThan(position.z + 0.17);
    }
});

describe("a pitch at the batter's head", () => {
  /** A spot on the head, seen from the joint: to the left, up and ahead of the face. */
  const spotOn = (bats: "R" | "L", [left, up, ahead]: [number, number, number]) => {
    const { position, turn: q } = headAtPitch({ who: "batter", bats });
    const [x, y, z] = [left, up, ahead];
    const [tx, ty, tz] = [
      2 * (q.y * z - q.z * y),
      2 * (q.z * x - q.x * z),
      2 * (q.x * y - q.y * x),
    ];
    return v(
      position.x + x + q.w * tx + q.y * tz - q.z * ty,
      position.y + y + q.w * ty + q.z * tx - q.x * tz,
      position.z + z + q.w * tz + q.x * ty - q.y * tx,
    );
  };
  const batter = (bats: "R" | "L") => headgearAtPitch([{ who: "batter", bats }]);

  it("glances off the helmet, the same from both sides of the plate", () => {
    const right = strikesHead(fly, at(spotOn("R", [0, 0.1, 0]), v(0, -0.05, 1), 41), batter("R"))!;
    const left = strikesHead(fly, at(spotOn("L", [0, 0.1, 0]), v(0, -0.05, 1), 41), batter("L"))!;
    expect(right).toMatchObject({ who: "batter", kind: "helmet" });
    expect(left.kind).toBe("helmet");
    expect(left.after.velocity.x).toBeCloseTo(-right.after.velocity.x, 1);
    expect(left.after.velocity.y).toBeCloseTo(right.after.velocity.y, 1);
    expect(left.after.velocity.z).toBeCloseTo(right.after.velocity.z, 1);
  });

  it("meets the guard in front of the ear toward the pitcher", () => {
    const ear = spotOn("R", [0.1, 0.0, 0.02]);
    expect(strikesHead(fly, at(ear, v(-0.3, 0, 1), 38), batter("R"))).toMatchObject({
      kind: "helmet",
    });
  });

  it("tells a face from a helmet", () => {
    const { position } = headAtPitch({ who: "batter", bats: "R" });
    const nose = spotOn("R", [0, 0, 0.14]);
    const into = v(position.x - nose.x, position.y - nose.y, position.z - nose.z);
    expect(strikesHead(fly, at(nose, into, 38), batter("R"))).toMatchObject({ kind: "head" });
  });
});

it("finds the pitcher's head when a ball is hit back at him", () => {
  const heads = headgearAtPitch([{ who: "pitcher", throws: "R" }]);
  const { position } = heads[0].poseAt(0);
  const liner = at(v(position.x, position.y + 0.8, position.z), v(position.x, 0, position.z), 44, 16); // prettier-ignore
  const hit = strikesHead(fly, liner, heads);
  expect(hit).toMatchObject({ who: "pitcher", kind: "head" });
  expect(hit!.after.velocity.z).toBeGreaterThan(0);
});

it("gives the same answer every time", () => {
  const { position } = headAtPitch({ who: "catcher" });
  const ball = { ...at(position, v(0.02, 0.01, 1), 39.7), spin: v(-210, 40, 12) };
  expect(strikesHead(fly, ball, BEHIND)).toEqual(strikesHead(fly, ball, BEHIND));
});

it("works on a foul tip in batting practice", async () => {
  const practice = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
  const struck = new Set<string>();
  // Most pitches are too far from the bat. One in some dozens is tipped into a mask.
  for (let number = 1; number <= 300 && struck.size === 0; number++) {
    const { flight, answer } = practice.pitch(number, {
      kind: practice.kinds[0],
      target: { x: 0, y: 0.2 },
    });
    // Only just above or below the ball.
    for (const under of [-0.4, -0.39, -0.38, -0.37, 0.21, 0.22, 0.23, 0.24, 0.25, 0.26]) {
      const aim = { x: flight.spot.x, y: flight.spot.y - under };
      const { outcome, recorded } = answer({ swing: true, at: flight.arrives, aim });
      const launch = recorded?.launch;
      if (outcome !== "foul" || !launch?.origin || Math.abs(launch.spray) < 120) continue;
      const hit = strikesHead(fly, offTheBat(launch), BEHIND);
      if (hit) struck.add(`${hit.who} ${hit.kind}`);
    }
  }
  expect([...struck].join()).toContain("mask");
});
