import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import type { Vec3 } from "../field/geometry";
import { jointsOf } from "../motion/solver";
import { sampleActor } from "./sampling";
import { handInRapier } from "./startedRapier";
import type { ActorTrack } from "./types";

const HIT = 2;
const STANDS = 4.5;

/** Somebody who runs toward second at 8 m/s, is stopped by the blow, and goes down where he is. */
const struck = (push: [number, number]): ActorTrack =>
  ({
    role: "SS",
    team: 0,
    playerId: "somebody",
    equipment: { glove: "R", head: "cap" },
    throws: "R",
    physique: { height: 1, heavy: 0, lean: 0, power: 0 },
    visible: [0, 10],
    path: [
      { t: 0, at: [0, -50], yaw: 0 },
      { t: HIT, at: [0, -34], yaw: 0 },
      { t: 10, at: [0, -34], yaw: 0 },
    ],
    segments: [
      { motion: "run", t0: 0, t1: HIT, offset: 0, params: { side: "R", style: 0.5 } },
      { motion: "stand", t0: HIT, t1: 10, offset: 0, params: { side: "R", style: 0.5 } },
    ],
    reaches: [],
    knockedDown: [{ t: HIT, until: STANDS, push, velocity: [0, 8] }],
  }) as unknown as ActorTrack;

const jointsAt = (track: ActorTrack, t: number): Record<string, Vec3> =>
  jointsOf(sampleActor(track, t).pose);
const hipsAt = (track: ActorTrack, t: number): number => jointsAt(track, t).pelvis[1];

// Rapier starts last, so that the first one falls without it.
describe("somebody who is knocked down before Rapier has started", () => {
  it("goes to the ground all the same", () => {
    const track = struck([0, -8]);
    expect(hipsAt(track, HIT - 0.1)).toBeGreaterThan(0.7);
    expect(hipsAt(track, HIT + 1)).toBeLessThan(0.45);
    expect(hipsAt(track, STANDS + 1)).toBeGreaterThan(0.8);
  });
});

describe("somebody who is knocked down", () => {
  beforeAll(async () => {
    await RAPIER.init();
    handInRapier(RAPIER);
  });

  it("lies on the ground with his whole body, and stands again when the game says", () => {
    const track = struck([0, -8]);
    const lying = jointsAt(track, HIT + 0.75);
    expect(lying.pelvis[1]).toBeLessThan(0.35);
    expect(lying.head[1]).toBeLessThan(0.45);
    expect(hipsAt(track, STANDS + 0.3)).toBeGreaterThan(0.8);
  });

  it("falls the way that he was pushed", () => {
    const leans = (push: [number, number]): number => {
      const { head, pelvis } = jointsAt(struck(push), HIT + 0.3);
      return head[0] - pelvis[0];
    };
    expect(leans([5, -6])).toBeGreaterThan(leans([-5, -6]) + 0.2);
  });

  it("never sinks into the ground, jumps from one picture to the next, or bends out of shape", () => {
    const track = struck([3, -7]);
    const wrong: string[] = [];
    let last: Record<string, Vec3> | null = null;
    for (let t = HIT - 0.2; t < STANDS + 0.6; t += 1 / 60) {
      const now = jointsAt(track, t);
      for (const [bone, at] of Object.entries(now)) {
        if (!at.every(Number.isFinite)) wrong.push(`${bone} is nowhere at ${t.toFixed(2)}`);
        if (at[1] < -0.1) wrong.push(`${bone} at ${at[1].toFixed(2)} m, ${t.toFixed(2)} s`);
        const from = last?.[bone];
        const metres = from ? Math.hypot(...at.map((n, i) => n - from[i])) : 0;
        if (metres > 0.35) wrong.push(`${bone} jumps ${metres.toFixed(2)} m at ${t.toFixed(2)}`);
      }
      last = now;
    }
    expect(wrong).toEqual([]);
  });

  it("falls the same in a replay", () => {
    const [once, again] = [struck([3, -7]), struck([3, -7])].map((track) =>
      jointsAt(track, HIT + 0.6),
    );
    expect(again).toEqual(once);
  });
});
