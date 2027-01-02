import {
  ANATOMY,
  type BodyDimensions,
  type BodyJoint,
  braceStrength,
  braceTorque,
  fallSegments,
  measureBody,
} from "@blipit/league";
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
import { jointTravel, tiltStop } from "./fallLimits";
import type { Rapier } from "./rapier";

/**
 * How somebody goes down after he has run into somebody: Rapier moves his trunk, head, arms and
 * legs from where they were, by the push that the game's engine worked out. His muscles hold on to
 * the pose that he had, but not hard enough to keep him up.
 */

export interface FallPad {
  normal: readonly [number, number];
  distance: number;
  height: number;
  half: number;
  middle: number;
}

/** Everything is in the frame of whoever falls, as he stood when he was hit, and at his size. */
export interface Knocked {
  pads?: readonly FallPad[];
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
  /** Roster values, excluding gear. Older movement profiles lack this field. */
  body?: BodyDimensions;
  seconds: number;
}

/** Pictures a second that are kept, and steps for each. */
export const KEPT = 60;
const STEPS = 4;
const GRAVITY = 9.81;
/** Radius of each capsule in metres for the reference build. */
export const RADII = {
  pelvis: 0.115,
  chest: 0.13,
  head: 0.095,
  upperarm: 0.05,
  forearm: 0.04,
  thigh: 0.075,
  shin: 0.05,
};
type Part = keyof typeof RADII;
/**
 * How hard muscles hold each joint where it was, N m for each radian, and how far it turns, in
 * degrees. Estimates: enough to look like somebody who catches himself.
 */
const JOINTS = {
  waist: { holds: 160, turns: 40 },
  neck: { holds: 40, turns: 45 },
  shoulder: { holds: 22, turns: 95 },
  hip: { holds: 60, turns: 75 },
  elbow: { holds: 12, name: "elbow" },
  knee: { holds: 30, name: "knee" },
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
  const fit = knocked.body ?? {
    ...ANATOMY.reference,
    heightCm: size * ANATOMY.reference.heightCm,
    bulk: 0,
    softness: 0,
  };
  const { weightKg } = fit;
  const mass = fallSegments(fit);
  const { width, waistWidth, limb } = measureBody(fit);
  // Positions and speeds are expressed in model metres. Newton metres therefore
  // divide by the square of the world scale. Angular speed is unchanged.
  const strength = braceStrength(fit) / (size * size);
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
    for (const {
      normal: [nx, nz],
      distance,
      height,
      half,
      middle,
    } of knocked.pads ?? []) {
      const angle = Math.atan2(nx, nz) / 2;
      const back = distance + 0.1;
      world.createCollider(
        rapier.ColliderDesc.cuboid(half, height / 2, 0.1)
          .setTranslation(nx * back - nz * middle, height / 2, nz * back + nx * middle)
          .setRotation({ x: 0, y: Math.sin(angle), z: 0, w: Math.cos(angle) })
          .setFriction(0.45)
          .setRestitution(0),
      );
    }
    const earlier = endsOf(before, was);
    const parts: Record<string, Limb> = {};
    for (const [name, [part, from, to]] of Object.entries(endsOf(now, is))) {
      const girth =
        part === "pelvis"
          ? waistWidth
          : part === "thigh" || part === "upperarm"
            ? width * Math.sqrt(limb)
            : width;
      const thick = RADII[part] * (part === "head" ? 1 : girth / size);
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
          .setMass(mass[part])
          .setFriction(0.7)
          .setRestitution(0)
          .setCollisionGroups(BODY_MEETS),
        body,
      );
      parts[name] = { body, middle };
    }

    /** Sets how hard every joint holds on, as a share of what it does at first. */
    const muscles: ((share: number) => void)[] = [];
    // At impact each body starts unturned. Parent axes are the player's left,
    // up and forward at that instant. Use the child's motion relative to the parent.
    const relative = (a: Limb, b: Limb) => {
      const parent = quat(a.body.rotation());
      const back = conjugate(parent);
      const rotation = multiply(back, quat(b.body.rotation()));
      const rate = rotate(back, sub(vec(b.body.angvel()), vec(a.body.angvel())));
      return { parent, rotation, rate, travel: jointTravel(rotation) };
    };
    const capacity = (joint: BodyJoint, angle: number, speed: number, share: number) => {
      // Rapier evaluates the spring demand implicitly during the solve. Limit
      // the available torque even at rest, before the impact starts movement.
      const { negativeNm, positiveNm } = ANATOMY.joints[joint];
      const peak = angle * share + 0.12 * speed > 0 ? -negativeNm : positiveNm;
      return Math.abs(braceTorque(joint, peak * strength * share, speed, strength * share));
    };
    const joined = (
      a: Limb,
      b: Limb,
      at: Vec3,
      kind: "waist" | "neck" | "hip" | "shoulder",
      mirror = 1,
    ) => {
      const { holds, turns } = JOINTS[kind];
      const names: Record<typeof kind, readonly BodyJoint[]> = {
        waist: ["bend", "turn", "side"],
        neck: ["neckBend", "neckTurn", "neckSide"],
        shoulder: ["shoulder", "armTurn", "lift"],
        hip: ["hip", "hipTurn", "hipOut"],
      };
      const signs = kind === "hip" || kind === "shoulder" ? [-1, mirror, mirror] : [1, 1, 1];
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
      const axes = [AngX, AngY, AngZ];
      axes.forEach((axis, i) => {
        ball.configureMotorModel(axis, rapier.MotorModel.ForceBased);
        rawSet.jointSetLimits(joint.handle, 3 + i, -turns * DEG, turns * DEG);
      });
      muscles.push((share) => {
        const { parent, rotation, rate, travel } = relative(a, b);
        axes.forEach((axis, i) => {
          const sign = signs[i];
          ball.configureMotorPosition(axis, 0, holds * strength * share, holds * strength * 0.12);
          ball.setMotorMaxForce(
            axis,
            capacity(names[kind][i], sign * travel[i], sign * rate[i], share),
          );
        });
        if (kind === "waist") {
          // Ligament resistance remains when active effort fades. It cannot
          // accelerate the whole player or stand in for a ground reaction.
          const stop = tiltStop(rotation, rate, turns * DEG);
          if (length(stop) > 0) {
            const impulse = scale(
              rotate(parent, stop),
              (world.timestep * weightKg) / ANATOMY.reference.weightKg,
            );
            b.body.applyTorqueImpulse(v3(impulse), true);
            a.body.applyTorqueImpulse(v3(scale(impulse, -1)), true);
          }
        }
      });
    };
    /** Elbows and knees only fold, from straight to flesh on flesh. */
    const hinged = (
      a: Limb,
      b: Limb,
      [from, at, to]: readonly [Vec3, Vec3, Vec3],
      pole: Vec3,
      { holds, name }: { holds: number; name: "elbow" | "knee" },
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
      const { minDeg, maxDeg } = ANATOMY.joints[name];
      joint.setLimits(
        Math.min(0, Math.max(0.05, minDeg * DEG) - bent),
        Math.max(0, maxDeg * DEG - bent),
      );
      joint.configureMotorModel(rapier.MotorModel.ForceBased);
      muscles.push((share) => {
        const { rate, travel } = relative(a, b);
        joint.configureMotorPosition(0, holds * strength * share, holds * strength * 0.12);
        joint.setMotorMaxForce(capacity(name, dot(travel, axis), dot(rate, axis), share));
      });
    };
    const { elbow, knee } = JOINTS;
    const { pelvis, chest, head } = parts;
    joined(pelvis, chest, is.spine_02, "waist");
    joined(chest, head, is.neck_01, "neck");
    for (const s of SIDES) {
      const [upper, fore] = [parts[`upperarm_${s}`], parts[`forearm_${s}`]];
      const [thigh, shin] = [parts[`thigh_${s}`], parts[`shin_${s}`]];
      joined(chest, upper, is[`upperarm_${s}`], "shoulder", s === "l" ? 1 : -1);
      joined(pelvis, thigh, is[`thigh_${s}`], "hip", s === "l" ? 1 : -1);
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
    chest.body.applyImpulseAtPoint(v3(scale(push, weightKg * (1 - AT_HIPS))), v3(struck), true);
    pelvis.body.applyImpulse(v3(scale(push, weightKg * AT_HIPS)), true);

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
        at = addScaled(at, vec(body.translation()), body.mass() / weightKg);
        goes = addScaled(goes, vec(body.linvel()), body.mass() / weightKg);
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
      for (let step = 0; step < STEPS; step++) {
        for (const hold of muscles) hold(1 - (1 - LETS_GO.to) * gone);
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
