import { headAt, headPoint, looseGear } from "@blipit/scene3d/timeline/headgear";
import { handPoint } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, Lying } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";
import { fillWaits, wipeForehead } from "./waiting";

const SECONDS = 60;
const [event] = playGame(42).events.filter(({ kind }) => kind === "pitch");
const pitcher = buildPlayScript(event, { stage: null, pacing: "realistic" }).actors.find(
  ({ role }) => role === "P",
)!;
/** The pitcher with a minute to himself. */
const waiting: ActorTrack = {
  ...pitcher,
  headgear: undefined,
  reaches: [],
  path: [{ t: 0, at: [0, -18.4], yaw: 0 }],
  segments: [
    { motion: "stand", t0: 0, t1: SECONDS, offset: 0, params: pitcher.segments[0].params },
  ],
};
const wait = (track: ActorTrack, seed: string) =>
  fillWaits(track, { quiet: [[0, SECONDS]], seed, duration: SECONDS });
const fill = (track: ActorTrack, seed: string) => wipeForehead([wait(track, seed)])[0];
const ON_GRASS: Lying = { at: [1, 0.1, 1], turn: [0, 0, 0, 1] };
const wipesIn = ({ segments }: ActorTrack) =>
  segments.filter(({ motion }) => motion === "cap_wipe");
const minutes = Array.from({ length: 40 }, (_, i) => fill(waiting, `${i}`));

describe("somebody who wipes his forehead", () => {
  it("does so now and then, once in a wait, with his cap in his hand", () => {
    const wiping = minutes.filter((track) => wipesIn(track).length);
    expect(wiping.length).toBeGreaterThan(3);
    expect(wiping.length).toBeLessThan(35);
    for (const track of minutes) expect(Boolean(track.headgear)).toBe(wiping.includes(track));
    for (const track of wiping) {
      const [{ t0, t1 }, ...more] = wipesIn(track);
      expect(more).toEqual([]);
      const { taken, on } = track.headgear!;
      expect(taken!).toBeGreaterThan(t0);
      expect(on!).toBeLessThan(t1);
      expect(headAt(track, taken! - 0.01)).toBe("cap");
      expect(headAt(track, (taken! + on!) / 2)).toBe("none");
      expect(headAt(track, on!)).toBe("cap");
    }
  });

  it("holds it beside his head, and it never jumps", () => {
    const track = minutes.find((one) => one.headgear)!;
    const { taken, on } = track.headgear!;
    const apart = (a: readonly number[], b: readonly number[]) =>
      Math.hypot(...a.map((value, i) => value - b[i]));
    for (let t = taken!; t < on! - 0.02; t += 0.01) {
      const { at } = looseGear(track, t)!;
      expect(apart(at, looseGear(track, t + 0.01)!.at), `at ${t}`).toBeLessThan(0.05);
      expect(apart(at, handPoint(track, t, "throwing"))).toBeLessThan(0.26);
      if (t > taken! + 0.9 && t < on! - 1)
        expect(apart(at, headPoint(track, t)), `at ${t}`).toBeGreaterThan(0.17);
    }
    expect(apart(looseGear(track, on! - 0.001)!.at, headPoint(track, on!))).toBeLessThan(0.02);
  });

  it("is one person in a play, the pitcher first, and nobody while another cap is off", () => {
    const fielders = Array.from({ length: 60 }, (_, i) => ({
      ...waiting,
      role: "CF" as const,
      playerId: `fielder-${i}`,
    }));
    const wiping = fielders.map((one) => fill(one, "a")).filter(({ headgear }) => headgear);
    expect(wiping.length).toBeGreaterThan(1);
    expect(wiping.length).toBeLessThan(20);
    const seed = `${minutes.findIndex(({ headgear }) => headgear)}`;
    const all = [...fielders, waiting].map((one) => wait(one, seed));
    const off = wipeForehead(all).filter(({ headgear }) => headgear);
    expect(off.map(({ role }) => role)).toEqual(["P"]);
    const lost = { ...all[0], headgear: { lies: ON_GRASS } };
    const after = wipeForehead([lost, ...all.slice(1)]);
    expect(after.filter(({ headgear }) => headgear)).toHaveLength(1);
    expect(after.flatMap(wipesIn)).toEqual([]);
  });

  it("is never somebody in a helmet, or who has just lost his cap", () => {
    const helmet = { ...waiting, equipment: { ...waiting.equipment, head: "helmet" as const } };
    const lost = { ...waiting, headgear: { lies: ON_GRASS } };
    for (let i = 0; i < 40; i++) {
      expect(fill(helmet, `${i}`).headgear).toBeUndefined();
      expect(wipesIn(fill(helmet, `${i}`))).toEqual([]);
      expect(fill(lost, `${i}`).headgear).toBe(lost.headgear);
      expect(wipesIn(fill(lost, `${i}`))).toEqual([]);
    }
  });
});
