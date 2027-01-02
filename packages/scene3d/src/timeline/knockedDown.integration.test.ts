import RAPIER from "@dimforge/rapier3d-compat";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { fenceDistance, type Vec3 } from "../field/geometry";
import { ballPoint, solePoint } from "../motion/reach";
import { ANKLE_HEIGHT, BALL_HEIGHT, SIDES } from "../motion/skeleton";
import { jointsOf } from "../motion/solver";
import { letBodyFall } from "../physics/bodyFall";
import { distanceToWall } from "../renderer/ballpark/layout";
import { BodyCheck, loadParts } from "../renderer/characters/bodyCheck.testHelper";
import { planFall } from "./knockedDown";
import { movePose } from "./poseBlend";
import { prepareFalls, sampleActor, toWorld } from "./sampling";
import { handInRapier } from "./startedRapier";
import type { ActorTrack } from "./types";

const HIT = 2;
const STANDS = 4.5;

/** Somebody who runs toward second at 8 m/s, is stopped by the blow, and goes down where he is. */
const beforePlanning = (push: [number, number]): ActorTrack => ({
  role: "SS",
  team: 0,
  playerId: "somebody",
  equipment: { glove: "field", head: "cap" },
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
});

const struck = (push: [number, number]): ActorTrack => {
  const track = beforePlanning(push);
  prepareFalls([track]);
  return track;
};

const jointsAt = (track: ActorTrack, t: number): Record<string, Vec3> =>
  jointsOf(sampleActor(track, t).pose);
const hipsAt = (track: ActorTrack, t: number): number => jointsAt(track, t).pelvis[1];

it.each(["field", "none"] as const)(
  "braces on the hands then plants both cleats with %s glove",
  async (glove) => {
    const body = new BodyCheck(await loadParts("near"));
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    const track = beforePlanning([5, 0]);
    track.equipment.glove = glove;
    track.path = [
      { t: 0, at: [0, -80], yaw: 0 },
      { t: 10, at: [0, -80], yaw: 0 },
    ];
    track.segments = [
      { motion: "stand", t0: 0, t1: 10, offset: 0, params: { side: "R", style: 0.5 } },
    ];
    track.knockedDown = [
      { t: 1, until: 3.2, push: [5, 0], velocity: [0, 0] },
      { t: 3.4, until: 5.6, push: [-4, 1], velocity: [0, 0] },
    ];
    // Like a play opened before Rapier starts, neither fall has stored frames.
    for (const hit of [1, 3.4, 1]) {
      const at = (s: number) => sampleActor(track, hit + s).pose;
      for (const t of [0.4, 0.7, 1.05]) {
        const pose = at(t);
        // Inspect the skinned vertices, not the invisible wrist or pocket.
        body.body(pose, track.physique, { throws: "R", glove });
        const low = (name: string, mirror: boolean) =>
          body
            .skin(body.shape(name, track.physique, mirror))
            .reduce((y, point) => Math.min(y, point.y), Infinity);
        expect(Math.abs(low("hand", true))).toBeLessThan(0.005);
        expect(Math.abs(low(glove === "none" ? "hand" : "glove", false))).toBeLessThan(0.005);
        if (glove === "field") expect(ballPoint(pose, "glove")[1]).toBeGreaterThan(0.04);
      }
      const stood = at(2.2);
      for (let i = 24; i <= 132; i++) {
        const pose = at(i / 60);
        const j = jointsOf(pose);
        const contact = Math.min(
          ...SIDES.flatMap((side) => [
            j[`calf_${side}`][1] - 0.075,
            j[`foot_${side}`][1] - ANKLE_HEIGHT,
            j[`ball_${side}`][1] - BALL_HEIGHT,
          ]),
        );
        expect(Math.abs(contact)).toBeLessThan(0.003);
        for (const side of SIDES) {
          if (i < (side === (hit === 1 ? "l" : "r") ? 88 : 110)) continue;
          const sole = solePoint(pose, side);
          const end = solePoint(stood, side);
          expect(Math.hypot(...sole.map((v, k) => v - end[k]))).toBeLessThan(0.003);
        }
      }
    }
  },
);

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
  afterAll(() => handInRapier(null));

  it("never steps Rapier when TV joins an unplanned Radio fall or replays it", () => {
    const track = beforePlanning([0, -8]);
    const watch = vi.spyOn(RAPIER.World.prototype, "step");
    try {
      const low = hipsAt(track, HIT + 1);
      expect(low).toBeLessThan(0.45);
      expect(hipsAt(track, STANDS + 1)).toBeGreaterThan(0.8);
      expect(hipsAt(track, HIT + 1)).toBe(low);
      expect(watch).not.toHaveBeenCalled();
    } finally {
      watch.mockRestore();
    }
  });

  it("lies on the ground with his whole body, and stands again when the game says", () => {
    const track = struck([0, -8]);
    const lying = jointsAt(track, HIT + 0.75);
    expect(lying.pelvis[1]).toBeLessThan(0.35);
    expect(lying.head[1]).toBeLessThan(0.45);
    expect(hipsAt(track, STANDS + 0.3)).toBeGreaterThan(0.8);
  });

  it("gives every limb the root speed once when the axes turn but the player does not", () => {
    const track = beforePlanning([0, 0]);
    const now = sampleActor(track, HIT - 0.1).pose;
    // The same orientation in the park, expressed before the root turns 0.04 radians.
    const before = movePose(now, 0, 0, 0.04);
    const step = RAPIER.World.prototype.step;
    const initial: { drift: number; spin: number }[] = [];
    const watch = vi.spyOn(RAPIER.World.prototype, "step").mockImplementationOnce(function (
      this: InstanceType<typeof RAPIER.World>,
    ) {
      this.forEachRigidBody((body) => {
        const v = body.linvel();
        const w = body.angvel();
        initial.push({ drift: Math.hypot(v.x, v.y, v.z - 8), spin: Math.hypot(w.x, w.y, w.z) });
      });
      step.call(this);
    });
    try {
      planFall((input) => letBodyFall(RAPIER, input), track.knockedDown![0], {
        size: 1,
        poseAt: (t) => (t < HIT ? before : now),
        rootAt: (t) => ({ at: [0, 8 * t], yaw: t < HIT ? -0.04 : 0, speed: 8, travelled: 8 * t }),
      });
      expect(initial).toHaveLength(11);
      for (const { drift, spin } of initial) {
        expect(drift).toBeLessThan(1e-5);
        expect(spin).toBeLessThan(1e-5);
      }
    } finally {
      watch.mockRestore();
    }
  });

  it("meets actual center-field padding during the fall and clears it through recovery", () => {
    const track = beforePlanning([2.532915, -3.562064]);
    const depth = fenceDistance(0);
    // Tick 15 of the held-ball contact fixture run at regulation depth.
    track.path = [
      { t: 0, at: [0, -depth + 0.4], yaw: -0.55 },
      { t: 0.3, at: [0.01, -depth + 0.4], yaw: -0.55 },
      { t: 0.34, at: [0.03, -depth + 0.4], yaw: -0.55 },
      { t: 3, at: [0.03, -depth + 0.4], yaw: -0.55 },
    ];
    track.segments = [
      { motion: "stand", t0: 0, t1: 3, offset: 0, params: { side: "R", style: 0.5 } },
    ];
    track.knockedDown = [{ t: 0.3, until: 2.5, push: [2.532915, -3.562064], velocity: [0, 0] }];
    let contacts = 0;
    const step = RAPIER.World.prototype.step;
    const watch = vi.spyOn(RAPIER.World.prototype, "step").mockImplementation(function (
      this: InstanceType<typeof RAPIER.World>,
    ) {
      step.call(this);
      this.forEachCollider((c) => {
        if (!c.parent() && c.translation().y > 0)
          this.contactPairsWith(c, (other) => {
            this.contactPair(c, other, (m) => {
              for (let i = 0; i < m.numContacts(); i++) if (m.contactImpulse(i) > 0) contacts++;
            });
          });
      });
    });
    try {
      prepareFalls([track]);
    } finally {
      watch.mockRestore();
    }
    expect(contacts).toBeGreaterThan(0);
    const replay = structuredClone(track);
    let closest = Infinity;
    for (let i = 18; i <= 165; i++) {
      const t = i / 60;
      const { pose, root, scale } = sampleActor(replay, t);
      const j = jointsOf(pose);
      const gap = (p: Vec3, r: number) => {
        const [x, , z] = toWorld(root, scale, p);
        return distanceToWall(x, z) - r * scale;
      };
      closest = Math.min(
        closest,
        gap(j.pelvis, 0.115),
        gap(j.head, 0.095),
        gap(j.spine_03, 0.13),
        ...SIDES.flatMap((s) => [
          gap(j[`foot_${s}`], ANKLE_HEIGHT),
          gap(j[`hand_${s}`], 0.04),
          gap(j[`calf_${s}`], 0.075),
        ]),
      );
    }
    expect(closest).toBeGreaterThan(-0.001);
    expect(closest).toBeLessThan(0.01);
    expect(hipsAt(replay, 2.5)).toBeGreaterThan(0.8);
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

  it.each([
    { weightKg: 75, bulk: -0.6, softness: 0.1 },
    { weightKg: 95, bulk: 0, softness: 0.2 },
    { weightKg: 115, bulk: 0.8, softness: 0.6 },
  ])("falls with $weightKg kg of body mass and recovers on the recorded clock", (build) => {
    const planned = beforePlanning([3, -7]);
    const heightCm = 186;
    planned.physique = { ...planned.physique, height: heightCm / 183 };
    planned.movement = {
      heightCm,
      body: { heightCm, ...build },
      massKg: build.weightKg + 0.595,
      stepSeconds: 0.02,
      run: [],
      slide: [],
      field: [],
      throw: [],
    };
    const step = RAPIER.World.prototype.step;
    const masses: number[] = [];
    const watch = vi.spyOn(RAPIER.World.prototype, "step").mockImplementationOnce(function (
      this: InstanceType<typeof RAPIER.World>,
    ) {
      this.forEachRigidBody((body) => masses.push(body.mass()));
      step.call(this);
    });
    try {
      prepareFalls([planned]);
      expect(watch).toHaveBeenCalledTimes((STANDS - HIT - 1.15) * 60 * 4);
      const track = structuredClone(planned);
      const start = jointsAt(track, HIT);
      const ground = jointsAt(track, HIT + 0.75);
      const back = jointsAt(track, STANDS + 0.3);
      expect(masses).toHaveLength(11);
      expect(masses.reduce((a, b) => a + b, 0)).toBeCloseTo(build.weightKg, 4);
      expect(start.pelvis[1]).toBeGreaterThan(0.7);
      expect(ground.pelvis[1]).toBeLessThan(0.35);
      expect(ground.head[1]).toBeLessThan(0.45);
      // At a recorded frame the arm must follow the same arc when sampled
      // just before or just after it. Re-planning the reach made it pop out.
      for (const frame of [171, 175, 179]) {
        const at = frame / 60;
        const centre = jointsAt(track, at);
        for (const offset of [-0.00001, 0.00001]) {
          const other = jointsAt(track, at + offset);
          for (const key of ["lowerarm_l", "lowerarm_r"]) {
            expect(Math.hypot(...other[key].map((v, i) => v - centre[key][i]))).toBeLessThan(0.001);
          }
        }
      }
      // The roll starts 0.55 s before he starts rising. Check the solved
      // elbows on both arms throughout it, not only the wrist goals.
      // Probe at solver frequency. A 60 Hz check missed the elbow
      // switching sides between frames. Guard against a 5 cm snap in 4 ms.
      let previous = jointsAt(track, STANDS - 1.15 - 0.55 - 1 / 240);
      for (let frame = 0; frame <= 132; frame++) {
        const t = STANDS - 1.15 - 0.55 + frame / 240;
        const rolling = jointsAt(track, t);
        for (const key of ["lowerarm_l", "lowerarm_r"]) {
          expect(rolling[key][1], `${key} at ${t} s`).toBeGreaterThanOrEqual(0);
          const travel = Math.hypot(...rolling[key].map((v, i) => v - previous[key][i]));
          expect(travel, `${key} at ${t} s`).toBeLessThan(0.05);
        }
        previous = rolling;
      }
      expect(back.pelvis[1]).toBeGreaterThan(0.8);
      expect(watch).toHaveBeenCalledTimes((STANDS - HIT - 1.15) * 60 * 4);
    } finally {
      watch.mockRestore();
    }
  });

  it("falls the same in a replay", () => {
    const [once, again] = [struck([3, -7]), struck([3, -7])].map((track) =>
      jointsAt(track, HIT + 0.6),
    );
    expect(again).toEqual(once);
  });
});
