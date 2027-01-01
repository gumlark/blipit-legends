import { Group, type Object3D, Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { sampleMotion, solvePose } from "../../../motion";
import { REST_SKELETON } from "../../../motion/skeleton";
import type { MotionName } from "../../../motion/types";
import type { PicturePhysics } from "../../../physics/picturePhysics";
import { CharacterRig } from "../rig";
import { FALLS, headFallAt, outward } from "./hairFall";
import { type Chains, curtain, HAIR_BONES, HairSwing, holdAt } from "./hairSwing";

const SWAY = { air: 1.3, rub: 10, bend: 110, shape: [240, 40], sags: 1.1, lifts: 1.5 } as const;
const LONG: Chains = curtain({ from: FALLS, to: 1.52, out: 0.008 }, SWAY, (a, y, out) =>
  outward(a, y, headFallAt(a, y) + out),
);
/** The middle of the back, where the last link of the third chain is. */
const TIP = HAIR_BONES.length + 2 * 4 + 3;

describe("hair that swings", () => {
  let rig: CharacterRig;
  let person: Group;
  let swing: HairSwing;
  beforeEach(() => {
    rig = new CharacterRig();
    person = new Group();
    person.add(rig.root);
    swing = new HairSwing(LONG, rig.skeleton, person);
  });
  const pose = (motion: MotionName, time: number) =>
    rig.apply(solvePose(sampleMotion(motion, time, { side: "R", style: 0.5 }), REST_SKELETON));
  const placeOf = (object: Object3D) => {
    object.updateWorldMatrix(true, false);
    return new Vector3().setFromMatrixPosition(object.matrixWorld);
  };
  /** How far the ends are behind the head, and above it. */
  const tip = () => placeOf(swing.skeleton.bones[TIP]).sub(placeOf(swing.skeleton.bones[0]));
  const walkTo = (time: number, speed: number) => {
    person.position.z = speed * time;
    pose(speed > 3 ? "run" : "stand", time);
    swing.update({ time, pace: speed });
  };

  it("hangs still on somebody who stands", () => {
    pose("stand", 0);
    swing.update({ time: 0, pace: 0 });
    const before = tip();
    for (let time = 0; time < 2; time += 1 / 60) {
      swing.update({ time, pace: 0 });
      expect(tip().distanceTo(before)).toBeLessThan(0.002);
    }
    expect(before.y).toBeLessThan(0);
  });

  it("blows back at a run, from the second picture on, and falls again", () => {
    walkTo(0, 0);
    const still = tip().z;
    let furthest = 0;
    walkTo(5, 6.5);
    walkTo(5 + 1 / 60, 6.5);
    expect(tip().z).toBeLessThan(still - 0.01);
    for (let time = 5 + 2 / 60; time < 6; time += 1 / 60) {
      walkTo(time, 6.5);
      furthest = Math.min(furthest, tip().z - still);
    }
    expect(furthest).toBeLessThan(-0.03);
    expect(furthest).toBeGreaterThan(-0.2);
  });

  it("goes on when a head that turned stops", () => {
    const turned = (time: number) => {
      person.rotation.y = Math.min(time, 0.3) * 5;
      pose("stand", 0);
      swing.update({ time, pace: 0 });
    };
    for (let time = 0; time < 0.31; time += 1 / 60) turned(time);
    const stopped = tip();
    for (let time = 0.31; time < 0.4; time += 1 / 60) turned(time);
    expect(tip().distanceTo(stopped)).toBeGreaterThan(0.004);
  });

  it("never stretches, tears off or breaks, however long a picture takes", () => {
    let time = 0;
    for (const step of [1 / 60, 0.3, 0, 1 / 240, 0.2, 3, 1 / 60, -2, 1 / 60]) {
      time += step;
      person.position.x = time * 7;
      walkTo(time, 6.5);
      const at = swing.skeleton.bones.slice(HAIR_BONES.length).map(placeOf);
      LONG.chains.forEach(({ links }, c) => {
        for (let link = 2; link < links.length; link++) {
          const long = new Vector3(...links[link]).distanceTo(new Vector3(...links[link - 1]));
          const [a, b] = [at[c * 4 + link - 2], at[c * 4 + link - 1]];
          expect(a.distanceTo(b)).toBeCloseTo(long, 3);
        }
      });
    }
  });

  it("goes along with the head while nobody asks it to swing", () => {
    person.position.set(4, 0, 2);
    person.updateMatrixWorld(true);
    const [, , , , end] = LONG.chains[2].links;
    expect(placeOf(swing.skeleton.bones[TIP]).distanceTo(new Vector3(4 + end[0], end[1], 2 + end[2]))).toBeLessThan(1e-6); // prettier-ignore
  });

  it("comes down within half a second once nobody asks it to swing", () => {
    walkTo(0, 0);
    const still = tip();
    for (let time = 1 / 60; time < 1; time += 1 / 60) walkTo(time, 6.5);
    pose("stand", 1);
    person.updateMatrixWorld(true);
    const blown = tip();
    expect(blown.distanceTo(still)).toBeGreaterThan(0.03);
    let before = blown;
    for (let time = 1; time < 1.5; time += 1 / 60) {
      swing.hang({ time, pace: 0 });
      const now = tip();
      expect(now.distanceTo(before)).toBeLessThan(0.02);
      before = now;
    }
    swing.hang({ time: 0.2, pace: 0 });
    expect(tip().distanceTo(before)).toBe(0);
    const bone = swing.skeleton.bones[TIP];
    const fresh = new HairSwing(LONG, rig.skeleton, person).skeleton.bones[TIP];
    bone.matrix.elements.forEach((value, i) => expect(value).toBeCloseTo(fresh.matrix.elements[i]));
  });

  it("swings as ever if a camera far away asks first at every moment", () => {
    const other = new HairSwing(LONG, rig.skeleton, person);
    for (let time = 0; time < 1; time += 1 / 60) {
      other.hang({ time, pace: 6.5 });
      walkTo(time, 6.5);
      other.update({ time, pace: 6.5 });
    }
    expect(other.skeleton.bones[TIP].matrix.elements).toEqual(
      swing.skeleton.bones[TIP].matrix.elements,
    );
  });

  it("goes on from where it hung still, without a jump, once somebody is close enough", () => {
    walkTo(0, 0);
    // Beyond that distance nobody asks it to swing, and it goes along with the head.
    person.position.z = 6.5 * 5;
    pose("run", 5);
    let before = tip();
    const still = before.clone();
    for (let picture = 0; picture < 60; picture++) {
      const time = 5 + picture / 60;
      person.position.z = 6.5 * time;
      pose("run", 5);
      swing.update({ time, pace: 6.5 }, picture === 0);
      const now = tip();
      expect(now.distanceTo(before)).toBeLessThan(picture === 0 ? 1e-6 : 0.012);
      before = now;
    }
    expect(before.z).toBeLessThan(still.z - 0.01);
  });

  it("shares every corner out between its nearest links", () => {
    for (const [chain, down] of [
      [0, 0],
      [1.3, 0.4],
      [3.9, 2.2],
      [9, 9],
      [-1, 3],
    ]) {
      // prettier-ignore
      const [bones, weights] = holdAt(LONG, chain, down);
      expect(weights.reduce((sum, w) => sum + w)).toBeCloseTo(1);
      for (const bone of bones) expect(bone).toBeLessThan(swing.skeleton.bones.length);
    }
  });

  describe("with physics", () => {
    /** Stands in for the physics of a picture: it lets the hair in, or it doesn't. */
    const physicsThat = (lets: boolean) => ({
      ready: true,
      letIn: vi.fn<PicturePhysics["letIn"]>(() => lets),
      settle: vi.fn<PicturePhysics["settle"]>(() => true),
      ask: vi.fn<PicturePhysics["ask"]>(),
      airAt: vi.fn<PicturePhysics["airAt"]>(() => new Vector3()),
      leave: vi.fn<PicturePhysics["leave"]>(),
    });
    const hairWith = (physics: ReturnType<typeof physicsThat>) => {
      swing = new HairSwing(LONG, rig.skeleton, person, null, physics as unknown as PicturePhysics);
    };
    const run = (pictures: number) => {
      for (let picture = 0; picture < pictures; picture++) walkTo(picture / 60, 6.5);
    };

    it("goes on by itself while physics has no place for it", () => {
      const physics = physicsThat(false);
      hairWith(physics);
      run(2);
      const early = tip();
      for (let picture = 2; picture < 30; picture++) walkTo(picture / 60, 6.5);
      expect(physics.letIn).toHaveBeenCalledWith(swing);
      expect(physics.settle).not.toHaveBeenCalled();
      expect(physics.ask).not.toHaveBeenCalled();
      expect(tip().distanceTo(early)).toBeGreaterThan(0.004);
    });

    it("settles once physics lets it in, and asks from the next picture on", () => {
      const physics = physicsThat(true);
      hairWith(physics);
      run(2);
      expect(physics.settle).toHaveBeenCalledTimes(1);
      expect(physics.ask).not.toHaveBeenCalled();
      walkTo(2 / 60, 6.5);
      expect(physics.ask).toHaveBeenCalledWith(swing);
      expect(physics.settle).toHaveBeenCalledTimes(1);
    });

    it("stays whole and hangs down when physics gives up on it", () => {
      hairWith(physicsThat(true));
      run(3);
      swing.giveUp();
      expect(swing.skeleton.bones[TIP].matrix.elements.every(Number.isFinite)).toBe(true);
      expect(tip().y).toBeLessThan(0);
    });
  });
});
