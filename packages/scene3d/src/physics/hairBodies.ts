import type { ImpulseJoint, RigidBody, World } from "@dimforge/rapier3d-compat";
import { Quaternion, Vector3 } from "three";

import {
  BEARD_MEETS,
  DRAG,
  GRAVITY,
  HAIR_MEETS,
  type Rapier,
  SHIRT_MEETS,
  SKULL_MEETS,
} from "./rapier";

/** One chain in the bind pose: where it is fast on the head, and where each of its links ends. */
export interface Strand {
  root: Vector3;
  ends: readonly Vector3[];
}
export interface HairSpec {
  strands: readonly Strand[];
  /** Radius of a link, in metres. */
  thick: number;
  /** Radians that it sags where it is fast, if somebody held it out level. Stiff hair sags less. */
  sags: number;
  /** Radians that it can lift there, from the way it was cut. */
  lifts: number;
  /** What it can't get into, as corners in the bind pose around it. A beard starts inside it. */
  skull: readonly Float32Array[] | null;
  /** On how many places of the shirt it can lie. */
  spots: number;
  /** How much larger than the bind pose the person is. */
  size: number;
}

/** Hair at one moment, in the order of the strands. */
export interface Lock {
  at: Vector3;
  speed: Vector3;
}

/** Every link weighs this many kilograms. Only what is relative to it matters. */
const MASS = 0.01;
/** Radians that a link can bend against the one above, to any side. More would be a fold. */
const BENDS = 0.42;
/**
 * Radius of what is under each place of a shirt. They overlap by far, so that hair can't get
 * between them, and are deep enough that whatever hits them hard comes out again.
 */
const SPOT = 0.075;
/** Metres above the cloth at which hair lies, or a collar would show through the hairs under it. */
const PILED = 0.017;
/** How head and shirt grip it. Any more, and a turn leaves it around the neck for good. */
const GRIP = 0.02;
/** Share of its turning that a link loses in a second, to the hairs beside it. */
const RUBS = 5;
/** How strongly the hair beside it keeps a link at its distance, per second squared. */
const BESIDE = 260;
const DOWN = new Vector3(0, -1, 0);
const NOWHERE = { x: 0, y: 0, z: 0 };
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };

/** The joint's own methods leave out limits, but the engine has them for every angle. */
interface Limits {
  jointSetLimits(joint: number, axis: number, min: number, max: number): void;
}

interface Link {
  body: RigidBody;
  /** From one end of it to the other, in the bind pose at this person's size. */
  runs: Vector3;
  long: number;
}

const above = new Vector3();
const along = new Vector3();
const middle = new Vector3();
const speed = new Vector3();
const before = new Vector3();
const push = new Vector3();
const lean = new Quaternion();
const turn = new Quaternion();

/**
 * The hair of one head, in whatever world it is given. It is a line of stiff links from the head
 * down, on joints that spring back to the shape in which it was cut and can't fold up. The head and
 * the shirt go where they are told.
 */
export class HairBodies {
  private readonly head: RigidBody;
  private readonly strands: { root: Vector3; links: Link[] }[];
  private readonly spots: RigidBody[] = [];

  constructor(
    rapier: Rapier,
    readonly world: World,
    { strands, thick, sags, lifts, skull, spots, size }: HairSpec,
  ) {
    const { ColliderDesc, RigidBodyDesc } = rapier;
    this.head = world.createRigidBody(RigidBodyDesc.kinematicPositionBased());
    for (const corners of skull ?? []) {
      const hull = ColliderDesc.convexHull(corners.map((value) => value * size));
      if (!hull) continue;
      world.createCollider(hull.setCollisionGroups(SKULL_MEETS).setFriction(GRIP), this.head);
    }
    const ball = ColliderDesc.ball(SPOT).setCollisionGroups(SHIRT_MEETS).setFriction(GRIP);
    for (let i = 0; i < spots; i++) {
      const spot = world.createRigidBody(RigidBodyDesc.kinematicPositionBased());
      world.createCollider(ball, spot);
      this.spots.push(spot);
    }
    const meets = skull ? HAIR_MEETS : BEARD_MEETS;
    this.strands = strands.map(({ root, ends }) => {
      let over: Link | null = null;
      let from = root;
      const links = ends.map((end, i) => {
        const runs = end.clone().sub(from).multiplyScalar(size);
        from = end;
        const link: Link = {
          runs,
          long: runs.length(),
          body: this.hang(rapier, runs, thick, meets),
        };
        const joint = this.world.createImpulseJoint(
          rapier.JointData.spherical(
            over ? over.runs.clone().multiplyScalar(0.5) : root.clone().multiplyScalar(size),
            runs.clone().multiplyScalar(-0.5),
          ),
          over?.body ?? this.head,
          link.body,
          true,
        );
        const below = ends.length - i;
        const load = (MASS * -GRAVITY.y * link.long * below * below) / 2;
        this.spring(rapier, joint, load / sags, i ? BENDS : lifts);
        over = link;
        return link;
      });
      return { root: root.clone().multiplyScalar(size), links };
    });
    this.strands.slice(1).forEach(({ links }, i) => {
      const beside = this.strands[i];
      links.forEach((link, k) => {
        const other = beside.links[k];
        const [a, b] = [strands[i].ends[k], strands[i + 1].ends[k]];
        this.world.createImpulseJoint(
          rapier.JointData.spring(
            a.distanceTo(b) * size,
            MASS * BESIDE,
            MASS * 2 * Math.sqrt(BESIDE),
            other.runs.clone().multiplyScalar(0.5),
            link.runs.clone().multiplyScalar(0.5),
          ),
          other.body,
          link.body,
          true,
        );
      });
    });
  }

  private hang(rapier: Rapier, runs: Vector3, thick: number, meets: number): RigidBody {
    const long = runs.length();
    // As hard to turn as something as thick as it is long, or the solver would leave joints open.
    const slow = MASS * long * long;
    const body = this.world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setAdditionalMassProperties(MASS, NOWHERE, { x: slow, y: slow, z: slow }, UPRIGHT)
        .setAngularDamping(RUBS)
        .setCanSleep(false),
    );
    const shape = rapier.ColliderDesc.capsule(Math.max(0.001, long / 2 - thick), thick)
      .setRotation(turn.setFromUnitVectors(DOWN, along.copy(runs).divideScalar(long)))
      .setDensity(0)
      .setFriction(GRIP)
      .setCollisionGroups(meets);
    this.world.createCollider(shape, body);
    return body;
  }

  private spring(rapier: Rapier, joint: ImpulseJoint, stiff: number, bends: number): void {
    // Rapier hands ball joints out without what they can do.
    Object.setPrototypeOf(joint, rapier.SphericalImpulseJoint.prototype);
    const ball = joint as InstanceType<Rapier["SphericalImpulseJoint"]>;
    const { rawSet } = joint as unknown as { rawSet: Limits };
    const { AngX, AngY, AngZ } = rapier.JointAxis;
    [AngX, AngY, AngZ].forEach((axis, turned) => {
      ball.configureMotorModel(axis, rapier.MotorModel.ForceBased);
      ball.configureMotorPosition(axis, 0, stiff, stiff * 0.1);
      // Three ways to move come before the three to turn.
      rawSet.jointSetLimits(joint.handle, 3 + turned, -bends, bends);
    });
  }

  /** Puts everything where it is, without any time going by. */
  put(at: Vector3, facing: Quaternion, locks: readonly Lock[], shirt: Float64Array): void {
    this.head.setTranslation(at, true);
    this.head.setRotation(facing, true);
    let i = 0;
    for (const { root, links } of this.strands) {
      above.copy(root).applyQuaternion(facing).add(at);
      before.set(0, 0, 0);
      links.forEach(({ body, runs }, k) => {
        const lock = locks[i++];
        if (k === 0) before.copy(lock.speed);
        along.copy(runs).applyQuaternion(facing).normalize();
        push.copy(lock.at).sub(above).normalize();
        lean.setFromUnitVectors(along, push);
        body.setTranslation(middle.copy(above).add(lock.at).multiplyScalar(0.5), true);
        body.setRotation(turn.copy(lean).multiply(facing), true);
        body.setLinvel(speed.copy(before).add(lock.speed).multiplyScalar(0.5), true);
        body.setAngvel(NOWHERE, true);
        above.copy(lock.at);
        before.copy(lock.speed);
      });
    }
    this.spots.forEach((spot, k) => spot.setTranslation(spotAt(shirt, k), true));
  }

  /** Where the head and the shirt will be after the next step of the world. */
  aim(at: Vector3, facing: Quaternion, shirt: Float64Array): void {
    this.head.setNextKinematicTranslation(at);
    // The same way to face has two signs, and from one to the other the head would spin all round.
    const flipped = facing.dot(this.head.rotation(turn) as Quaternion) < 0;
    lean.copy(facing);
    if (flipped) lean.set(-facing.x, -facing.y, -facing.z, -facing.w);
    this.head.setNextKinematicRotation(lean);
    this.spots.forEach((spot, k) => spot.setNextKinematicTranslation(spotAt(shirt, k)));
  }

  /**
   * What air of that speed does to it in a step. `calm` slows it down further, as a share of its
   * speed in a second, on a head that stands still.
   */
  blow(air: Vector3, seconds: number, calm = 0): void {
    for (const { links } of this.strands)
      for (const { body } of links) {
        push.copy(air).sub(body.linvel(speed));
        // However hard it blows, air can't take hair further along than it goes itself.
        push.multiplyScalar(Math.min(1, DRAG * push.length() * seconds));
        push.addScaledVector(speed, Math.exp(-calm * seconds) - 1);
        body.applyImpulse(push.multiplyScalar(MASS), true);
      }
  }

  /** Where the end of every link is now. */
  read(locks: readonly Lock[]): void {
    let i = 0;
    for (const { root, links } of this.strands) {
      above.copy(root).applyQuaternion(this.head.rotation(turn)).add(this.head.translation(middle));
      for (const { body, runs, long } of links) {
        const lock = locks[i++];
        along.copy(runs).applyQuaternion(body.rotation(turn)).multiplyScalar(0.5);
        body.translation(lock.at);
        lock.at.add(along);
        // Joints give a hair's breadth, and what is drawn doesn't.
        lock.at.sub(above).setLength(long).add(above);
        body.linvel(lock.speed);
        above.copy(lock.at);
      }
    }
  }

  /** Takes it out of its world, joints and all. */
  remove(): void {
    for (const { links } of this.strands)
      for (const { body } of links) this.world.removeRigidBody(body);
    for (const spot of this.spots) this.world.removeRigidBody(spot);
    this.world.removeRigidBody(this.head);
  }
}

/** Every six numbers are a place on top of the shirt and the way it faces. */
const spotAt = (shirt: Float64Array, k: number): Vector3 =>
  middle.fromArray(shirt, k * 6).addScaledVector(push.fromArray(shirt, k * 6 + 3), PILED - SPOT);
