import type R from "@dimforge/rapier3d-compat";
import type { Collider, RigidBody, SoftBody, World } from "@dimforge/rapier3d-compat";

import type { Vec3 } from "../field/geometry";
import { groundHeight } from "../field/ground";
import type { Quat } from "../motion/types";
import {
  add,
  alignFrame,
  conjugate,
  cross,
  dot,
  length,
  mix,
  rotate,
  scale,
  sub,
} from "../motion/vec";
import { type Gear, isMask } from "../timeline/worn";
import { GEAR_SHAPES } from "./gearShapes";

/** The physics engine, loaded and started. Nothing in here imports it. */
export type Rapier = typeof R;

/** A part of somebody that a hat can strike. */
export interface Limb {
  from: Vec3;
  to: Vec3;
  radius: number;
}
export interface Placed {
  at: Vec3;
  turn: Quat;
}
export interface Falling {
  gear: Gear;
  /** For a helmet that covers the other ear. */
  mirrored: boolean;
  /** Size of whoever wore it. */
  size: number;
  /** Where it is as it is let go. */
  from: Placed;
  /** What it was given by a hand, or by the head that it slips from. */
  velocity: Vec3;
  spin: Vec3;
  /** Heads and bodies near it at that moment. The first one is the head it was on. */
  limbs: (seconds: number) => readonly Limb[];
  /** Metres a second in which the air goes. */
  wind?: Vec3;
}
/** The way of something that fell: how it lay at every picture, the same whenever it is looked up. */
export interface Fall {
  /** Seven numbers for each: where its middle is, and its turn. */
  way: number[];
  /** For a cap: how far each point of its crown has given way, in its own frame and its own size. */
  crown?: number[];
}

/** Pictures a second that are kept, and steps for each. */
export const KEPT = 60;
const STEPS = 4;
/** Seconds after which it lies still, whatever it does. */
const LONGEST = 6;
/** Metres from his head at which he can't touch it any more. */
const AWAY = 2.6;
const GRAVITY = 9.81;
const AIR = 1.2;

/**
 * Kilograms, and how it meets the ground. A fitted cap weighs about 90 grams, a helmet for one ear
 * a little over half a kilogram, and so does a mask with its pads.
 * One that covers the whole head weighs much more: the umpire's model of a common one is sold as
 * 3 lb 4 oz, 1.47 kg. Nearly round and that heavy, it presses into grass and dirt and rolls out in
 * a metre or two: `sinks` is how far ahead of its middle, in metres, the ground then holds it up.
 */
const KINDS: Record<Gear, { mass: number; bounce: number; grip: number; sinks?: number }> = {
  cap: { mass: 0.09, bounce: 0.05, grip: 0.75 },
  helmet: { mass: 0.56, bounce: 0.42, grip: 0.45 },
  mask: { mass: 0.58, bounce: 0.25, grip: 0.55 },
  hockey: { mass: 1.4, bounce: 0.1, grip: 0.6, sinks: 0.07 },
};
/** Metres over the ground at which the crown of a cap turns to cloth. In the air it keeps its shape. */
const SOFT = 0.35;
/** Share of the cap's weight in its crown. The brim is a board with cloth around it. */
const CROWN = 0.45;
/** How stiff cloth with a lining is. */
const CLOTH = { hold: 45, bend: 14, calm: 1 };
/**
 * Air on it, as shares of the push of air that is stopped: on a flat brim; as it goes over something
 * round, where it pulls at the sides and the top; behind it, once it has come away; and from inside.
 */
const PUSH = { flat: 1.6, over: 1.2, parts: -0.2, behind: 0.35, opens: 2.2, caught: 0.8 };

/** Who meets whom. The crown is sewn to the band and never pushes it away. */
const meeting = (is: number, meets: number): number => ((is << 16) | meets) >>> 0;
const [REST, GEAR_IS, CLOTH_IS] = [1, 2, 4];
const GEAR_MEETS = meeting(GEAR_IS, REST);
const CLOTH_MEETS = meeting(CLOTH_IS, REST);

const at3 = ([x, y, z]: Vec3) => ({ x, y, z });
const at4 = ([x, y, z, w]: Quat) => ({ x, y, z, w });
const vec = ({ x, y, z }: { x: number; y: number; z: number }): Vec3 => [x, y, z];
const quat = ({ x, y, z, w }: { x: number; y: number; z: number; w: number }): Quat => [x, y, z, w];

const limbPose = ({ from, to }: Limb): Placed => {
  const way = sub(to, from);
  const long = length(way);
  const up: Vec3 = long > 1e-6 ? scale(way, 1 / long) : [0, 1, 0];
  const side: Vec3 = Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  return { at: mix(from, to, 0.5), turn: alignFrame([0, 1, 0], [1, 0, 0], up, side) };
};

interface Panel {
  mid: Vec3;
  out: Vec3;
  area: number;
  flat: boolean;
}

/**
 * Lets a hat go and writes down where it goes. It pauses after every step and shows its way so
 * far, so that whoever asks can spread the work; how it is spread makes no difference to what comes out.
 */
export function* letFall(rapier: Rapier, falling: Falling): Generator<readonly number[], Fall> {
  const { gear, mirrored, size, from, limbs, wind = [0, 0, 0] } = falling;
  const { mass, bounce, grip, sinks } = KINDS[gear];
  const flip = mirrored ? -1 : 1;
  const point = (list: readonly number[], i: number): Vec3 => [
    (list[i] * flip * size) / 1000,
    (list[i + 1] * size) / 1000,
    (list[i + 2] * size) / 1000,
  ];
  const world: World = new rapier.World({ x: 0, y: -GRAVITY, z: 0 });
  try {
    world.timestep = 1 / (KEPT * STEPS);
    world.numSolverIterations = 8;
    world.lengthUnit = 0.15;

    // The ground under it, sloped as it is there.
    const floor = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased());
    world.createCollider(
      rapier.ColliderDesc.cuboid(30, 0.5, 30)
        .setTranslation(0, -0.5, 0)
        .setFriction(0.8)
        .setRestitution(0.3),
      floor,
    );
    const level = ([x, , z]: Vec3) => {
      const y = groundHeight(x, z);
      const e = 0.1;
      const slope: Vec3 = [
        (groundHeight(x - e, z) - groundHeight(x + e, z)) / (2 * e),
        1,
        (groundHeight(x, z - e) - groundHeight(x, z + e)) / (2 * e),
      ];
      const up = scale(slope, 1 / length(slope));
      floor.setTranslation({ x, y, z }, true);
      floor.setRotation(at4(alignFrame([0, 1, 0], [1, 0, 0], up, [1, 0, 0])), true);
    };
    level(from.at);

    const body: RigidBody = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(...from.at)
        .setRotation(at4(from.turn))
        .setLinvel(...falling.velocity)
        .setAngvel(at3(falling.spin))
        .setCanSleep(false),
    );
    const pieces = GEAR_SHAPES[gear];
    /** Rolling costs it speed while it lies on the ground. */
    const slowRoll = () => {
      const spins = vec(body.angvel());
      const speed = length(spins);
      if (!sinks || speed < 1e-3) return;
      let touches = false;
      const ground = floor.collider(0);
      for (let i = 0; i < body.numColliders(); i++)
        world.contactPair(body.collider(i), ground, () => (touches = true));
      if (!touches) return;
      const { x, y, z } = body.principalInertia();
      const loses = (sinks * size * mass * GRAVITY * world.timestep) / ((x + y + z) / 3);
      body.setAngvel(at3(scale(spins, Math.max(0, 1 - loses / speed))), true);
    };
    const panels: Panel[] = [];
    const stiff = pieces.filter(({ soft }) => !soft);
    const heavy = stiff.reduce((sum, { panel }) => sum + panel[6], 0);
    const light = pieces.reduce((sum, { panel }) => sum + panel[6], -heavy);
    const own = light ? mass * (1 - CROWN) : mass;
    /** The crown while it still keeps its shape. */
    const hard: Collider[] = [];
    for (const { soft, hull, panel } of pieces) {
      const [nx, ny, nz] = [panel[3] * flip, panel[4], panel[5]];
      panels.push({
        mid: point(panel, 0),
        out: [nx, ny, nz],
        area: panel[6] * 1e-4 * size * size,
        flat: ny > 0.9 && panel[1] < 20 && !isMask(gear),
      });
      const points = new Float32Array(hull.length);
      for (let i = 0; i < hull.length; i += 3) points.set(point(hull, i), i);
      const desc = rapier.ColliderDesc.convexHull(points)!;
      const weighs = soft ? (mass - own) / light : own / heavy;
      const collider = world.createCollider(
        desc
          .setMass(weighs * panel[6])
          .setFriction(grip)
          .setRestitution(bounce)
          .setCollisionGroups(GEAR_MEETS),
        body,
      );
      if (soft) hard.push(collider);
    }

    // The crown of a cap: cloth, sewn onto the band.
    let crown: SoftBody | null = null;
    const rest: Vec3[] = [];
    const { points: shape, triangles, held } = GEAR_SHAPES.crown;
    if (gear === "cap") for (let i = 0; i < shape.length; i += 3) rest.push(point(shape, i));
    const sew = () => {
      const [at, turn] = [vec(body.translation()), quat(body.rotation())];
      const [middle, moves] = [vec(body.worldCom()), vec(body.linvel())];
      const spins = vec(body.angvel());
      for (const collider of hard) world.removeCollider(collider, true);
      const desc = rapier.SoftBodyDesc.trimesh(
        new Float32Array(rest.flatMap((p) => add(at, rotate(turn, p)))),
        new Uint32Array(triangles),
      )!;
      const material = new rapier.SoftBodyMaterial();
      material.edgeSoftness = { naturalFrequency: CLOTH.hold, dampingRatio: CLOTH.calm };
      material.bendSoftness = { naturalFrequency: CLOTH.bend, dampingRatio: CLOTH.calm };
      desc
        .setMaterial(material)
        .setMass(mass * CROWN)
        .setShapeMatching(false)
        .setVolumePreservation(false)
        .setOriented(false)
        .setParticleRadius(0.003)
        .setCanSleep(false)
        .setSurfaceCollider(
          rapier.ColliderDesc.ball(0.01)
            .setFriction(grip)
            .setRestitution(0)
            .setCollisionGroups(CLOTH_MEETS),
        );
      crown = world.createSoftBody(desc);
      rest.forEach((p, i) => {
        const arm = sub(add(at, rotate(turn, p)), middle);
        crown!.setParticleVelocity(i, at3(add(moves, cross(spins, arm))));
        if (i < held) crown!.attachParticle(i, body);
      });
    };

    const first = limbs(0);
    const people = first.map((limb) => {
      const { at, turn } = limbPose(limb);
      const one = world.createRigidBody(
        rapier.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(...at)
          .setRotation(at4(turn)),
      );
      world.createCollider(
        rapier.ColliderDesc.capsule(length(sub(limb.to, limb.from)) / 2, limb.radius)
          .setFriction(0.3)
          .setRestitution(0.1),
        one,
      );
      return one;
    });

    const way: number[] = [];
    const gave: number[] = [];
    const keep = () => {
      const [at, turn] = [vec(body.translation()), quat(body.rotation())];
      way.push(...at, ...turn);
      if (!crown) {
        for (let i = 0; i < rest.length; i++) gave.push(0, 0, 0);
        return;
      }
      const now = crown.particlePositions();
      const back = conjugate(turn);
      rest.forEach((p, i) => {
        const moved = sub(rotate(back, sub([now[3 * i], now[3 * i + 1], now[3 * i + 2]], at)), p);
        gave.push(...scale(moved, 1 / size));
      });
    };
    keep();
    // Somebody's limbs are looked up half as often, and not at all once he is well away.
    const known = new Map<number, readonly Limb[]>([[0, first]]);
    const look = (picture: number): readonly Limb[] => {
      let limb = known.get(picture);
      if (!limb) known.set(picture, (limb = limbs(picture / KEPT)));
      return limb;
    };
    let near = true;
    let still = 0;
    for (let picture = 1; picture <= LONGEST * KEPT && still < KEPT / 3; picture++) {
      const even = 2 * Math.floor((picture - 1) / 2);
      const [a, b] = near ? [look(even), look(even + 2)] : [first, first];
      yield way;
      for (let step = 1; step <= STEPS; step++) {
        const share = (picture - 1 - even + step / STEPS) / 2;
        if (near)
          people.forEach((one, i) => {
            const { at, turn } = limbPose({
              from: mix(a[i].from, b[i].from, share),
              to: mix(a[i].to, b[i].to, share),
              radius: 0,
            });
            one.setNextKinematicTranslation(at3(at));
            one.setNextKinematicRotation(at4(turn));
          });
        blow(body, panels, wind);
        world.step();
        slowRoll();
        yield way;
      }
      const at = vec(body.translation());
      level(at);
      keep();
      if (rest.length && !crown && at[1] - groundHeight(at[0], at[2]) < SOFT * size) sew();
      if (near && picture % 2 === 0 && length(sub(at, b[0].from)) > AWAY) {
        near = false;
        for (const one of people) world.removeRigidBody(one);
      }
      const slow = length(vec(body.linvel())) < 0.03 && length(vec(body.angvel())) < 0.3;
      still = slow ? still + 1 : 0;
    }
    return { way, ...(rest.length > 0 && { crown: gave }) };
  } finally {
    world.free();
  }
}

/** What the air does to it: a push on every panel by its own speed through the air. */
const blow = (body: RigidBody, panels: readonly Panel[], wind: Vec3): void => {
  const [turn, middle] = [quat(body.rotation()), vec(body.worldCom())];
  const [moves, spins] = [vec(body.linvel()), vec(body.angvel())];
  const at = vec(body.translation());
  let [force, torque]: [Vec3, Vec3] = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  // Air that goes in at the opening pushes from inside.
  const through = sub(wind, moves);
  const speed = Math.max(1e-6, length(through));
  const open = dot(through, rotate(turn, [0, 1, 0])) / speed;
  const inside = Math.min(PUSH.caught, Math.max(0, PUSH.opens * open)) * speed * speed;
  for (const { mid, out, area, flat } of panels) {
    const arm = sub(add(at, rotate(turn, mid)), middle);
    const past = sub(through, cross(spins, arm));
    const face = rotate(turn, out);
    const fast = Math.max(1e-6, length(past));
    const meets = -dot(past, face) / fast;
    const push = flat
      ? PUSH.flat * meets
      : meets > PUSH.parts
        ? 1 - PUSH.over * (1 - meets * meets)
        : -PUSH.behind;
    const f = scale(face, -0.5 * AIR * area * (push * fast * fast - (flat ? 0 : inside)));
    force = add(force, f);
    torque = add(torque, cross(arm, f));
  }
  body.resetForces(true);
  body.resetTorques(true);
  body.addForce(at3(force), true);
  body.addTorque(at3(torque), true);
};

/** Where it is that many seconds after it came loose. */
export const fallAt = (way: readonly number[], seconds: number): Placed & { share: number } => {
  const last = way.length / 7 - 1;
  const share = Math.min(last, Math.max(0, seconds * KEPT));
  const i = Math.min(last - 1, Math.floor(share)) * 7;
  const k = share - i / 7;
  const read = (n: number) => way[i + n] + (way[i + 7 + n] - way[i + n]) * k;
  const same = way[i + 3] * way[i + 10] + way[i + 4] * way[i + 11] + way[i + 5] * way[i + 12] + way[i + 6] * way[i + 13]; // prettier-ignore
  const turn = [3, 4, 5, 6].map(
    (n) => way[i + n] * (1 - k) + way[i + 7 + n] * k * (same < 0 ? -1 : 1),
  );
  const size = Math.hypot(...turn);
  return {
    at: [read(0), read(1), read(2)],
    turn: turn.map((x) => x / size) as unknown as Quat,
    share,
  };
};
