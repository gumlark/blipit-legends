import RAPIER from "@dimforge/rapier3d-compat";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { groundHeight } from "../field/ground";
import { canFall, fallenAt, handInRapier, headPoint, looseGear, workOnFall } from "./headgear";
import { sampleRoot } from "./sampling";
import type { ActorTrack, Headgear } from "./types";
import type { Gear } from "./worn";

beforeAll(async () => {
  await RAPIER.init();
  handInRapier(RAPIER);
});
afterEach(() => vi.restoreAllMocks());

/** Somebody who runs 40 m at 8 m/s, and loses it after two seconds. */
const runner = (head: Gear, headgear: Headgear = { thrown: { t: 2 } }): ActorTrack =>
  ({
    role: "CF",
    team: 0,
    playerId: "somebody",
    equipment: { glove: "none", head },
    throws: "R",
    physique: { height: 1, heavy: 0, lean: 0, power: 0 },
    visible: [0, 10],
    path: [
      { t: 0, at: [0, -60], yaw: 0 },
      { t: 5, at: [0, -20], yaw: 0 },
    ],
    segments: [{ motion: "run", t0: 0, t1: 5, offset: 0, params: { side: "R", style: 0.5 } }],
    reaches: [],
    headgear,
  }) as unknown as ActorTrack;

describe.each(["cap", "helmet"] as const)("a %s that slips off a runner", (head) => {
  const track = runner(head);

  it("goes no way up of its own, and comes down behind him on the way he ran", () => {
    const [, from] = looseGear(track, 2)!.at;
    let [highest, lands] = [0, 0];
    for (let t = 2; t < 8; t += 0.02) {
      const [x, y, z] = looseGear(track, t)!.at;
      highest = Math.max(highest, y - from);
      if (!lands && y - groundHeight(x, z) < 0.15) lands = t - 2;
      expect(y - groundHeight(x, z)).toBeGreaterThan(0);
    }
    expect(highest).toBeLessThan(0.12);
    expect(lands).toBeGreaterThan(0.55);
    // A helmet may tumble down his back first.
    expect(lands).toBeLessThan(1.7);
    const { at } = fallenAt(track, Infinity);
    expect(at[2]).toBeGreaterThan(sampleRoot(track, 2).at[1] + 1);
    expect(sampleRoot(track, 2 + lands).at[1] - looseGear(track, 2 + lands)!.at[2]).toBeGreaterThan(0.4); // prettier-ignore
  });

  it("tips back on his head before it goes, without a jump", () => {
    for (let t = 1.7; t < 2.4; t += 0.01) {
      const [a, b] = [t, t + 0.01].map((when) => looseGear(track, when)?.at ?? headPoint(track, when)); // prettier-ignore
      if (looseGear(track, t)) expect(Math.hypot(...a.map((v, i) => v - b[i]))).toBeLessThan(0.12);
    }
  });

  it("falls the same way, however the work is spread", () => {
    const other = runner(head);
    let slices = 0;
    while (!workOnFall(other, 0)) slices += 1;
    expect(slices).toBeGreaterThan(20);
    for (const t of [2.1, 2.7, 3.5]) expect(looseGear(other, t)).toEqual(looseGear(track, t));
  });
});

it("leaves a cap with its crown out of shape, and a helmet hard", () => {
  const { crown } = fallenAt(runner("cap"), Infinity);
  expect(Math.max(...crown!.map(Math.abs))).toBeGreaterThan(0.008);
  expect(fallenAt(runner("helmet"), Infinity).crown).toBeUndefined();
});

it("lands about where a hand throws it", () => {
  const toward: [number, number] = [-2, -42];
  const track = runner("mask", { taken: 1.7, thrown: { t: 2, toward } });
  const { at } = fallenAt(track, Infinity);
  expect(Math.hypot(at[0] - toward[0], at[2] - toward[1])).toBeLessThan(2.5);
});

it("can't fall before there is any physics", () => {
  handInRapier(null);
  expect(canFall()).toBe(false);
  expect(workOnFall(runner("cap"), 1)).toBe(true);
  handInRapier(RAPIER);
});
