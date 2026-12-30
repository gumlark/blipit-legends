import type { ImpulseJoint, RigidBody, World } from "@dimforge/rapier3d-compat";

import type { Vec3 } from "../field/geometry";
import { REST_SKELETON, type Side, SIDES } from "../motion/skeleton";
import { type JointPositions, jointsOf, solveTorso } from "../motion/solver";
import type { BodyPose, Quat } from "../motion/types";
import {
  add,
  addScaled,
  alignFrame,
  conjugate,
  cross,
  DEG,
  dot,
  fromYawPitchRoll,
  length,
  mix,
  multiply,
  normalize,
  perpendicular,
  reject,
  rotate,
  scale,
  sub,
  toYawPitchRoll,
} from "../motion/vec";
import type { Rapier } from "./rapier";

/**
 * How somebody goes down after he has run into somebody: Rapier moves his trunk, head, arms and
 * legs from where they were, by the push that the game's engine worked out. His muscles hold on to
 * the pose that he had, but not hard enough to keep him up.
 */

/** Everything is in the frame of whoever falls, as he stood when he was hit, and at his size. */
export interface Knocked {
  /** How he was a moment before, and at the blow. */
  poses: readonly [before: BodyPose, now: BodyPose];
  /** Seconds between the two. */
  apart: number;
  /** Metres a second at which he went over the ground, and what the blow changed about that. */
  velocity: Vec3;
  push: Vec3;
  /** Where the middle of him is on the ground after that many seconds, as the engine has it. */
  track: (seconds: number) => readonly [x: number, z: number];
  /** His size, so that he falls as fast as anybody. */
  size: number;
  seconds: number;
}

/** Pictures a second that are kept, and steps for each. */
export const KEPT = 60;
const STEPS = 4;
const GRAVITY = 9.81;
const KG = 84;
/**
 * Shares of a man's weight, after de Leva (1996), with half of the belly at the pelvis, hands at the
 * forearms and feet at the shins. And how thick each part is, in metres.
 */
const PARTS = {
  pelvis: { weighs: 0.194, thick: 0.115 },
  chest: { weighs: 0.241, thick: 0.13 },
  head: { weighs: 0.069, thick: 0.095 },
  upperarm: { weighs: 0.027, thick: 0.05 },
  forearm: { weighs: 0.022, thick: 0.04 },
  thigh: { weighs: 0.142, thick: 0.075 },
  shin: { weighs: 0.057, thick: 0.05 },
} as const;
type Part = keyof typeof PARTS;
/**
 * How hard muscles hold each joint where it was, N m for each radian, and how far it turns, in
 * degrees. Estimates: enough to look like somebody who catches himself.
 */
const JOINTS = {
  waist: { holds: 160, turns: 40 },
  neck: { holds: 40, turns: 45 },
  shoulder: { holds: 22, turns: 95 },
  hip: { holds: 60, turns: 75 },
  elbow: { holds: 12, folds: 145 },
  knee: { holds: 30, folds: 140 },
} as const;
/** A blow meets the chest this share of the way up from the pelvis to the shoulders, and the hips. */
const MEETS = 0.62;
/** How much of it the hips take. An estimate: two who collide meet from hip to shoulder. */
const AT_HIPS = 0.45;
/** Once he goes down he lets go: seconds until his muscles hold only this share. */
const LETS_GO = { in: 0.45, to: 0.3 };
/** How strongly he is kept over the spot where the engine has him, for each second squared. */
const KEEPS = 25;

/** Nobody's own parts push each other: his joints already keep them apart. */
const BODY_MEETS = (2 << 16) | 1;
const v3 = ([x, y, z]: Vec3) => ({ x, y, z });
const v4 = ([x, y, z, w]: Quat) => ({ x, y, z, w });
const vec = ({ x, y, z }: { x: number; y: number; z: number }): Vec3 => [x, y, z];
const quat = ({ x, y, z, w }: { x: number; y: number; z: number; w: number }): Quat => [x, y, z, w];

interface Limb {
  body: RigidBody;
  /** Its middle at the start. Every part starts unturned, so offsets are as they were then. */
  middle: Vec3;
}

const handAt = (pose: BodyPose, side: Side): Vec3 =>
  addScaled(
    side === "l" ? pose.handL : pose.handR,
    side === "l" ? pose.handDirL : pose.handDirR,
    0.1,
  );
const shouldersOf = (j: JointPositions): Vec3 => mix(j.upperarm_l, j.upperarm_r, 0.5);

/** The two ends of every part. */
const endsOf = (pose: BodyPose, j: JointPositions): Record<string, [Part, Vec3, Vec3]> => {
  const shoulders = shouldersOf(j);
  return {
    pelvis: ["pelvis", mix(j.thigh_l, j.thigh_r, 0.2), mix(j.thigh_l, j.thigh_r, 0.8)],
    chest: ["chest", mix(j.spine_02, shoulders, 0.25), mix(j.spine_02, shoulders, 0.85)],
    head: ["head", j.head, add(j.head, scale(sub(j.head, j.neck_01), 0.8))],
    ...Object.fromEntries(
      SIDES.flatMap((s): [string, [Part, Vec3, Vec3]][] => [
        [`upperarm_${s}`, ["upperarm", j[`upperarm_${s}`], j[`lowerarm_${s}`]]],
        [`forearm_${s}`, ["forearm", j[`lowerarm_${s}`], handAt(pose, s)]],
        [`thigh_${s}`, ["thigh", j[`thigh_${s}`], j[`calf_${s}`]]],
        [`shin_${s}`, ["shin", j[`calf_${s}`], j[`foot_${s}`]]],
      ]),
    ),
  };
};

const pointed = (way: Vec3): Quat => {
  const up = normalize(way);
  return alignFrame([0, 1, 0], [1, 0, 0], up, perpendicular(up));
};

/** Lets somebody fall, and gives back how he is at every picture, in the frame that he had. */
export const letBodyFall = (rapier: Rapier, knocked: Knocked): BodyPose[] => {
  const { poses, apart, velocity, push, track, size, seconds } = knocked;
  const [before, now] = poses;
  const [was, is] = poses.map(jointsOf);
  const world: World = new rapier.World({ x: 0, y: -GRAVITY / size, z: 0 });
  try {
    world.timestep = 1 / (KEPT * STEPS);
    world.numSolverIterations = 12;
    world.createCollider(
      rapier.ColliderDesc.cuboid(30, 0.5, 30)
        .setTranslation(0, -0.5, 0)
        .setFriction(0.7)
        .setRestitution(0),
    );
    const earlier = endsOf(before, was);
    const parts: Record<string, Limb> = {};
    for (const [name, [part, from, to]] of Object.entries(endsOf(now, is))) {
      const { weighs, thick } = PARTS[part];
      const [, a, b] = earlier[name];
      const [middle, long] = [mix(from, to, 0.5), length(sub(to, from))];
      const moved = scale(sub(middle, mix(a, b, 0.5)), 1 / apart);
      // How it turned from the last moment to this one.
      const spin = scale(cross(normalize(sub(b, a)), normalize(sub(to, from))), 1 / apart);
      const body = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic()
          .setTranslation(...middle)
          .setLinvel(...add(velocity, moved))
          .setAngvel(v3(spin))
          .setAngularDamping(0.6)
          .setCanSleep(false),
      );
      world.createCollider(
        rapier.ColliderDesc.capsule(Math.max(0.01, long / 2), thick)
          .setRotation(v4(pointed(sub(to, from))))
          .setMass(KG * weighs)
          .setFriction(0.7)
          .setRestitution(0)
          .setCollisionGroups(BODY_MEETS),
        body,
      );
      parts[name] = { body, middle };
    }

    /** Sets how hard every joint holds on, as a share of what it does at first. */
    const muscles: ((share: number) => void)[] = [];
    const joined = (a: Limb, b: Limb, at: Vec3, holds: number, turns: number) => {
      const joint = world.createImpulseJoint(
        rapier.JointData.spherical(v3(sub(at, a.middle)), v3(sub(at, b.middle))),
        a.body,
        b.body,
        true,
      );
      // Rapier hands ball joints out without what they can do.
      Object.setPrototypeOf(joint, rapier.SphericalImpulseJoint.prototype);
      const ball = joint as InstanceType<Rapier["SphericalImpulseJoint"]>;
      const { rawSet } = joint as unknown as {
        rawSet: { jointSetLimits(handle: number, axis: number, lo: number, hi: number): void };
      };
      const { AngX, AngY, AngZ } = rapier.JointAxis;
      [AngX, AngY, AngZ].forEach((axis, i) => {
        ball.configureMotorModel(axis, rapier.MotorModel.ForceBased);
        muscles.push((n) => ball.configureMotorPosition(axis, 0, holds * n, holds * 0.12));
        rawSet.jointSetLimits(joint.handle, 3 + i, -turns * DEG, turns * DEG);
      });
    };
    /** Elbows and knees only fold, from straight to flesh on flesh. */
    const hinged = (
      a: Limb,
      b: Limb,
      [from, at, to]: readonly [Vec3, Vec3, Vec3],
      pole: Vec3,
      { holds, folds }: { holds: number; folds: number },
    ) => {
      const [above, below] = [normalize(sub(at, from)), normalize(sub(to, at))];
      const folded = cross(above, below);
      const axis =
        length(folded) > 0.05
          ? normalize(folded)
          : normalize(cross(reject(pole, above), above), perpendicular(above));
      const bent = Math.acos(Math.min(1, Math.max(-1, dot(above, below))));
      const joint = world.createImpulseJoint(
        rapier.JointData.revolute(v3(sub(at, a.middle)), v3(sub(at, b.middle)), v3(axis)),
        a.body,
        b.body,
        true,
      ) as ImpulseJoint & InstanceType<Rapier["RevoluteImpulseJoint"]>;
      joint.setLimits(Math.min(0, 0.05 - bent), Math.max(0, folds * DEG - bent));
      joint.configureMotorModel(rapier.MotorModel.ForceBased);
      muscles.push((n) => joint.configureMotorPosition(0, holds * n, holds * 0.12));
    };
    const { waist, neck, shoulder, hip, elbow, knee } = JOINTS;
    const { pelvis, chest, head } = parts;
    joined(pelvis, chest, is.spine_02, waist.holds, waist.turns);
    joined(chest, head, is.neck_01, neck.holds, neck.turns);
    for (const s of SIDES) {
      const [upper, fore] = [parts[`upperarm_${s}`], parts[`forearm_${s}`]];
      const [thigh, shin] = [parts[`thigh_${s}`], parts[`shin_${s}`]];
      joined(chest, upper, is[`upperarm_${s}`], shoulder.holds, shoulder.turns);
      joined(pelvis, thigh, is[`thigh_${s}`], hip.holds, hip.turns);
      const left = s === "l";
      hinged(
        upper,
        fore,
        [is[`upperarm_${s}`], is[`lowerarm_${s}`], is[`hand_${s}`]],
        left ? now.elbowL : now.elbowR,
        elbow,
      );
      hinged(
        thigh,
        shin,
        [is[`thigh_${s}`], is[`calf_${s}`], is[`foot_${s}`]],
        left ? now.kneeL : now.kneeR,
        knee,
      );
    }
    const struck = mix(is.pelvis, shouldersOf(is), MEETS);
    chest.body.applyImpulseAtPoint(v3(scale(push, KG * (1 - AT_HIPS))), v3(struck), true);
    pelvis.body.applyImpulse(v3(scale(push, KG * AT_HIPS)), true);

    // What the pose is told from.
    const torso = solveTorso(now, REST_SKELETON);
    const skull = multiply(torso.chest, fromYawPitchRoll(now.headRot));
    const on = ({ body, middle }: Limb, p: Vec3): Vec3 =>
      add(vec(body.translation()), rotate(quat(body.rotation()), sub(p, middle)));
    const turned = ({ body }: Limb, p: Vec3): Vec3 => rotate(quat(body.rotation()), p);
    const pose = (): BodyPose => {
      const [p, c, h] = [
        [pelvis, torso.pelvis],
        [chest, torso.chest],
        [head, skull],
      ].map(([limb, at]) => multiply(quat((limb as Limb).body.rotation()), at as Quat));
      const limb = (a: string, b: string, end: Vec3) => {
        const [upper, lower] = [parts[a], parts[b]];
        const [root, joint, tip] = [
          on(upper, a.startsWith("thigh") ? is[a as "thigh_l"] : is[a as "upperarm_l"]),
          on(lower, a.startsWith("thigh") ? is[`calf_${a.at(-1) as Side}`] : is[`lowerarm_${a.at(-1) as Side}`]), // prettier-ignore
          on(lower, end),
        ];
        return { tip, bends: normalize(sub(joint, mix(root, tip, 0.5))) };
      };
      const [armL, armR] = [
        limb("upperarm_l", "forearm_l", now.handL),
        limb("upperarm_r", "forearm_r", now.handR),
      ];
      const [legL, legR] = [
        limb("thigh_l", "shin_l", is.foot_l),
        limb("thigh_r", "shin_r", is.foot_r),
      ];
      const [foreL, foreR] = [parts.forearm_l, parts.forearm_r];
      return {
        ...now,
        pelvis: on(pelvis, now.pelvis),
        pelvisRot: toYawPitchRoll(p),
        chestRot: toYawPitchRoll(multiply(conjugate(p), c)),
        headRot: toYawPitchRoll(multiply(conjugate(c), h)),
        handL: armL.tip,
        handR: armR.tip,
        handDirL: turned(foreL, now.handDirL),
        handDirR: turned(foreR, now.handDirR),
        palmL: turned(foreL, now.palmL),
        palmR: turned(foreR, now.palmR),
        elbowL: armL.bends,
        elbowR: armR.bends,
        kneeL: legL.bends,
        kneeR: legR.bends,
        footL: legL.tip,
        footR: legR.tip,
        footLoose: [1, 1],
        batDir: null,
      };
    };

    const all = Object.values(parts);
    const middleOf = (): [Vec3, Vec3] => {
      let [at, goes]: [Vec3, Vec3] = [
        [0, 0, 0],
        [0, 0, 0],
      ];
      for (const { body } of all) {
        at = addScaled(at, vec(body.translation()), body.mass() / KG);
        goes = addScaled(goes, vec(body.linvel()), body.mass() / KG);
      }
      return [at, goes];
    };
    const [[startX, , startZ]] = middleOf();
    const [x0, z0] = track(0);
    const kept = [pose()];
    const dt = 1 / KEPT;
    for (let picture = 1; picture <= seconds * KEPT; picture++) {
      const [a, b] = [track((picture - 1) * dt), track(picture * dt)];
      const gone = Math.min(1, (picture * dt) / LETS_GO.in);
      for (const hold of muscles) hold(1 - (1 - LETS_GO.to) * gone);
      for (let step = 0; step < STEPS; step++) {
        const [at, goes] = middleOf();
        // The ground's friction is the engine's own: here only the difference is made up for.
        const pull = [
          [a[0] - x0 + startX - at[0], (b[0] - a[0]) / dt - goes[0]],
          [a[1] - z0 + startZ - at[2], (b[1] - a[1]) / dt - goes[2]],
        ].map(([off, slower]) => KEEPS * off + 2 * Math.sqrt(KEEPS) * slower);
        for (const { body } of all) {
          body.resetForces(true);
          body.addForce({ x: pull[0] * body.mass(), y: 0, z: pull[1] * body.mass() }, true);
        }
        world.step();
      }
      kept.push(pose());
    }
    return kept;
  } finally {
    world.free();
  }
};
