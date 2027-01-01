import type { BodyFrame, BodyRig } from "@blipit/engine";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { buildBodyRig } from "./bodyRig";

let normal: BodyRig;
beforeAll(async () => {
  await loadPhysics();
  normal = buildBodyRig(R);
});

describe("full body response", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("bakes a repeatable, serializable profile and releases every world", () => {
    const release = vi.spyOn(R.World.prototype, "free");
    const rig = buildBodyRig(R);
    expect(release).toHaveBeenCalledTimes(5);
    expect(rig.massKg).toBeCloseTo(84.595, 3);
    expect(rig.stepSeconds).toBe(0.02);
    expect(JSON.parse(JSON.stringify(rig))).toStrictEqual(rig);
    expect(buildBodyRig(R)).toStrictEqual(rig);
  });

  it("rejects invalid loads and actuator settings before starting a solve", () => {
    const create = vi.spyOn(R.World.prototype, "createRigidBody");
    for (const options of [
      { friction: -1 },
      { strength: Infinity },
      { ballKg: NaN },
      { heightCm: 159 },
      { heightCm: 216 },
      { heightCm: NaN },
      { weightKg: 44 },
      { weightKg: 181 },
      { weightKg: Infinity },
      { bulk: -1.01 },
      { bulk: 1.01 },
      { softness: -0.01 },
      { softness: 0.81 },
    ]) {
      expect(() => buildBodyRig(R, options)).toThrow("Invalid body parameters");
    }
    expect(create).not.toHaveBeenCalled();
  });

  it("uses the reference athlete when measurements are absent", () => {
    expect(normal.heightCm).toBe(183);
    expect(buildBodyRig(R, { heightCm: 183, weightKg: 84, bulk: 0, softness: 0 })).toStrictEqual(
      normal,
    );
  });

  it("scales the stance, contacts and reach across the player measurement limits", () => {
    const distance = (a: BodyFrame["pelvis"], b: BodyFrame["pelvis"]) =>
      Math.hypot(...a.map((u, i) => u - b[i]));
    for (const heightCm of [160, 215]) {
      const scale = heightCm / 183;
      for (const weightKg of [45, 180])
        for (const bulk of [-1, 1])
          for (const softness of [0, 0.8]) {
            const rig = buildBodyRig(R, { heightCm, weightKg, bulk, softness });
            expect(rig.heightCm).toBe(heightCm);
            expect(rig.body).toEqual({ heightCm, weightKg, bulk, softness });
            expect(rig.massKg).toBeCloseTo(weightKg + 0.595, 4);
            for (const motion of ["run", "field", "slide", "throw", "knees"] as const) {
              const frames = rig[motion]!;
              const start = frames[0];
              const reference = normal[motion]![0];
              expect(start.pelvis[1]).toBeCloseTo(reference.pelvis[1] * scale, 3);
              expect(start.footL[0]).toBeCloseTo(reference.footL[0] * scale, 3);
              expect(start.footL[1]).toBeCloseTo(reference.footL[1] * scale, 3);
              expect(distance(start.chest, start.pelvis)).toBeCloseTo(0.469 * scale, 3);
              expect(distance(start.kneeL, start.footL)).toBeCloseTo(0.4641 * scale, 3);
              expect(distance(start.elbowR, start.handR)).toBeCloseTo((0.2806 + 0.135) * scale, 3);
              expect(
                Math.min(...frames.map((f) => Math.min(f.footL[1], f.footR[1]))),
              ).toBeGreaterThan(0.08 * scale);
            }
            const peak = (frames: BodyFrame[]) =>
              frames.reduce((a, b) => (a.handVelocity[0] > b.handVelocity[0] ? a : b));
            const kneeling = rig.knees!;
            const release = peak(kneeling);
            expect(release.handR[1]).toBeLessThan(peak(rig.throw).handR[1] - 0.2);
            expect(release.handVelocity[0]).toBeGreaterThan(0);
            for (const f of kneeling.slice(0, kneeling.indexOf(release) + 1))
              expect(f.kneeR[1]).toBeCloseTo(0.075 * scale, 2);
          }
    }
  });

  it("redistributes measured mass within the body while preserving ball and glove loads", () => {
    const step = R.World.prototype.step;
    const inspect = (softness: number) => {
      let kilograms = 0;
      const gear: [number, number][] = [];
      let waist = 0;
      vi.spyOn(R.World.prototype, "step").mockImplementationOnce(function (this: R.World) {
        this.forEachRigidBody((body) => {
          kilograms += body.mass();
          const shape = body.collider(0);
          if (
            shape.shapeType() === R.ShapeType.Cuboid &&
            Math.abs(shape.halfExtents()!.y - (0.11 * 202) / 183) < 1e-5
          )
            waist = body.mass();
        });
        this.forEachCollider((c) => {
          if (
            c.shapeType() === R.ShapeType.Ball &&
            (Math.abs(c.radius() - 0.037) < 1e-5 || Math.abs(c.radius() - 0.1) < 1e-5)
          )
            gear.push([c.radius(), c.mass()]);
        });
        step.call(this);
      });
      const rig = buildBodyRig(R, { heightCm: 202, weightKg: 105, bulk: 1, softness });
      expect(kilograms).toBeCloseTo(rig.massKg, 4);
      expect(gear).toHaveLength(2);
      expect(gear.find(([radius]) => radius < 0.05)?.[1]).toBeCloseTo(0.145, 4);
      expect(gear.find(([radius]) => radius > 0.05)?.[1]).toBeCloseTo(0.45, 4);
      return { waist, rig };
    };
    const muscular = inspect(0);
    const soft = inspect(0.8);
    expect(muscular.waist).toBeGreaterThan(0);
    expect(soft.waist).toBeGreaterThan(muscular.waist);
    expect(soft.rig.throw.at(-1)!.handVelocity).not.toEqual(
      muscular.rig.throw.at(-1)!.handVelocity,
    );
  });

  it("disposes of an interrupted solve", () => {
    const release = vi.spyOn(R.World.prototype, "free");
    vi.spyOn(R.World.prototype, "step").mockImplementationOnce(() => {
      throw Error("interrupted");
    });
    expect(() => buildBodyRig(R)).toThrow("interrupted");
    expect(release).toHaveBeenCalledOnce();
  });

  it("matches measured segment lengths, including the hand loads, across all five motions", () => {
    const distance = (a: BodyFrame["pelvis"], b: BodyFrame["pelvis"]) =>
      Math.hypot(...a.map((u, i) => u - b[i]));
    for (const frames of [normal.run, normal.field, normal.slide, normal.throw, normal.knees!]) {
      for (const f of frames) {
        // Hips are 114 mm from the pelvis centre. Include this offset in
        // the diagonal, and allow 5 mm joint compliance on the long links.
        const thigh = Math.hypot(0.4404, 0.114);
        expect(distance(f.kneeL, f.pelvis)).toBeCloseTo(thigh, 2);
        expect(distance(f.kneeR, f.pelvis)).toBeCloseTo(thigh, 2);
        expect(distance(f.footL, f.kneeL)).toBeCloseTo(0.4641, 2);
        expect(distance(f.footR, f.kneeR)).toBeCloseTo(0.4641, 2);
        expect(distance(f.chest, f.pelvis)).toBeCloseTo(0.469, 2);
        expect(distance(f.handL, f.elbowL)).toBeCloseTo(0.2806 + 0.102, 3);
        expect(distance(f.handR, f.elbowR)).toBeCloseTo(0.2806 + 0.135, 3);
        expect(Math.min(f.footL[1], f.footR[1])).toBeGreaterThan(0.08);
        expect(Math.abs(f.lean)).toBeLessThan(1);
        expect(Math.abs(f.twist)).toBeLessThan(1);
      }
    }
  });

  it("accounts for the solver's actual contact impulses, independently of COM velocity", () => {
    const step = R.World.prototype.step;
    const impulses: number[] = [];
    let kneeImpulse = 0;
    vi.spyOn(R.World.prototype, "step").mockImplementation(function (this: R.World) {
      step.call(this);
      let floor: R.Collider | undefined;
      this.forEachCollider((c) => {
        if (!c.parent()) floor = c;
      });
      if (!floor) throw Error("Missing ground");
      const surface = floor;
      let vertical = 0;
      this.contactPairsWith(surface, (part) => {
        this.contactPair(surface, part, (manifold) => {
          const knee =
            part.shapeType() === R.ShapeType.Ball && Math.abs(part.radius() - 0.075) < 1e-5;
          for (let i = 0; i < manifold.numContacts(); i++) {
            const impulse = Math.abs(manifold.normal().y) * manifold.contactImpulse(i);
            vertical += impulse;
            if (knee) kneeImpulse += impulse;
          }
        });
      });
      impulses.push(vertical);
    });
    const rig = buildBodyRig(R);
    expect(kneeImpulse).toBeGreaterThan(40);
    const frames = [rig.run, rig.slide, rig.field, rig.throw, rig.knees!].flatMap((a) =>
      a.slice(1),
    );
    const count = impulses.length / frames.length;
    expect(Number.isInteger(count)).toBe(true);
    frames.forEach((f, i) => {
      const measured = impulses
        .slice(i * count, (i + 1) * count)
        .reduce((sum, value) => sum + value, 0);
      expect(f.groundImpulse[1]).toBeCloseTo(measured, 2);
    });
  });

  it("pushes off on a running step, loads the fielding leg and slows while sliding", () => {
    const { run, field, slide } = normal;
    expect(run.at(-1)!.velocity[0] - run[0].velocity[0]).toBeGreaterThan(0.3);
    expect(run.at(-1)!.footR[0]).toBeGreaterThan(run.at(-1)!.footL[0]);
    expect(field.at(-1)!.velocity[0]).toBeLessThan(field[0].velocity[0] * 0.75);
    expect(field[0].pelvis[1] - field.at(-1)!.pelvis[1]).toBeGreaterThan(0.1);
    expect(slide.at(-1)!.pelvis[1]).toBeLessThan(0.23);
    expect(slide.at(-1)!.lean).toBeLessThan(-0.35);
    for (let i = 1; i < slide.length; i++) {
      expect(slide[i].velocity[0]).toBeLessThanOrEqual(slide[i - 1].velocity[0] + 0.01);
      expect(slide[i].velocity[0]).toBeGreaterThan(2.5);
    }
    for (const leg of [field, normal.throw]) {
      for (const frame of leg) {
        const [x, y, z] = frame.footL;
        expect(
          Math.hypot(x - leg[0].footL[0], y - leg[0].footL[1], z - leg[0].footL[2]),
        ).toBeLessThan(0.05);
      }
    }
  });

  it("loses propulsion and braking without traction, retaining vertical contact", () => {
    const smooth = buildBodyRig(R, { friction: 0 });
    for (const motion of ["run", "slide", "field", "throw"] as const) {
      const frames = smooth[motion];
      for (const f of frames) {
        expect(f.velocity[0]).toBeCloseTo(frames[0].velocity[0], 3);
        expect(f.groundImpulse[0]).toBeCloseTo(0, 2);
      }
      expect(Math.max(...frames.map((f) => f.groundImpulse[1]))).toBeGreaterThan(15);
    }
  });

  it("keeps a knee down through release and loses the standing throw's drive", () => {
    const kneeling = normal.knees!;
    expect(kneeling).toHaveLength(normal.throw.length);
    const peak = (frames: BodyFrame[]) =>
      frames.reduce((best, frame) => (frame.handVelocity[0] > best.handVelocity[0] ? frame : best));
    const release = peak(kneeling);
    const standing = peak(normal.throw);
    for (const f of kneeling.slice(0, kneeling.indexOf(release) + 1)) {
      expect(f.kneeR[1]).toBeCloseTo(0.075, 2);
      expect(f.footL[1]).toBeLessThan(0.11);
      expect(f.pelvis[1]).toBeGreaterThan(0.46);
      expect(f.pelvis[1]).toBeLessThan(0.54);
    }
    expect(release.handR[1]).toBeLessThan(standing.handR[1] - 0.2);
    expect(release.handVelocity[0]).toBeGreaterThan(standing.handVelocity[0] * 0.8);
    expect(release.handVelocity[0]).toBeLessThan(standing.handVelocity[0]);
    expect(Math.hypot(...release.handVelocity.slice(1))).toBeLessThan(3);
  });

  it("transfers the planted leg's load through trunk rotation before the hand reaches release speed", () => {
    const a = normal.throw;
    const peak = (get: (f: BodyFrame, i: number) => number) => {
      const values = a.map(get);
      return values.indexOf(Math.max(...values));
    };
    const load = peak((f) => f.groundImpulse[1]);
    const turn = peak((f, i) => (i > 0 ? f.twist - a[i - 1].twist : 0));
    const release = peak((f) => f.handVelocity[0]);
    expect(load).toBeGreaterThan(0);
    expect(turn).toBeGreaterThan(load);
    expect(release).toBeGreaterThan(turn);
    expect(a[release].pelvis[1] - a[load].pelvis[1]).toBeGreaterThan(0.05);
    const [forward, vertical, lateral] = a[release].handVelocity;
    expect(forward).toBeGreaterThan(16);
    expect(forward).toBeLessThan(26);
    expect(Math.hypot(vertical, lateral)).toBeLessThan(3);
    expect(a.at(-1)!.handR[1]).toBeLessThan(a[release].handR[1]);
    for (const options of [{ strength: 0.6 }, { ballKg: 0.4 }, { friction: 0 }]) {
      const reduced = buildBodyRig(R, options).throw;
      expect(Math.max(...reduced.map((f) => f.handVelocity[0]))).toBeLessThan(forward - 1);
    }
  });
});
