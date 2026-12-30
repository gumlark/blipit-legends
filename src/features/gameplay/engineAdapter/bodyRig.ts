import type { BodyFrame, BodyRig } from "@blipit/engine";
import type R from "@dimforge/rapier3d-compat";

type Motion = "run" | "slide" | "field" | "throw" | "knees";
type Point = BodyFrame["pelvis"];
type Options = {
  strength?: number;
  ballKg?: number;
  friction?: number;
  heightCm?: number;
  weightKg?: number;
  bulk?: number;
  softness?: number;
};

const DT = 0.02;
const SUBSTEPS = 2;
const RAD = Math.PI / 180;
const G = 9.81;
const KG = 84;
const GLOVE = 0.45;
const ANKLE = 0.093;

const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
const flex = v(0, 0, 1);
const axial = v(0, 1);
const identity = { ...v(), w: 1 };
const offset = (a: R.Vector, b: R.Vector) => v(a.x + b.x, a.y + b.y, a.z + b.z);
const cross = (a: R.Vector, b: R.Vector) =>
  v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const rotate = (q: R.Rotation, a: R.Vector) => {
  const b = cross(q, a);
  const c = cross(q, b);
  return v(a.x + 2 * (q.w * b.x + c.x), a.y + 2 * (q.w * b.y + c.y), a.z + 2 * (q.w * b.z + c.z));
};
const turn = (q: R.Rotation, axis: R.Vector, degrees: number) => {
  const c = Math.cos((degrees * RAD) / 2);
  const s = Math.sin((degrees * RAD) / 2);
  const b = cross(q, axis);
  return {
    x: q.x * c + (q.w * axis.x + b.x) * s,
    y: q.y * c + (q.w * axis.y + b.y) * s,
    z: q.z * c + (q.w * axis.z + b.z) * s,
    w: q.w * c - (q.x * axis.x + q.y * axis.y + q.z * axis.z) * s,
  };
};
const point = (body: R.RigidBody, p: R.Vector) =>
  offset(body.translation(), rotate(body.rotation(), p));
const round = (x: number) => {
  if (!Number.isFinite(x)) throw Error("Non-finite body response");
  return Math.round(x * 10000) / 10000 || 0;
};
const tuple = (p: R.Vector): Point => [round(p.x), round(p.y), round(p.z)];

// Motor targets and timing are model settings. Initial foot locations and
// velocity describe the approach to a single loaded step. They are never
// reapplied after the first frame. The free pelvis can rise, tip and skid.
type ArmDrive = [shoulder: number, elbow: number, shoulderGoal: number, elbowGoal: number];
interface Drive {
  frames: number;
  height: number;
  velocity: R.Vector;
  left: [number, number];
  right: [number, number];
  legs: [Point, Point]; // hip, knee, ankle in degrees
  lean: [number, number];
  twist: [number, number];
  arms: [ArmDrive, ArmDrive];
}
const standingThrow: Drive = {
  frames: 18,
  height: 0.757,
  velocity: v(1.5, -0.1),
  left: [0.49, ANKLE],
  right: [-0.47, 0.15],
  legs: [
    [33, -46, 13],
    [-34, -27, 42],
  ],
  lean: [-4, 19],
  twist: [-47, -2],
  arms: [
    [95, 21, 19, 109],
    [86, -107, -65, -16],
  ],
};
const drives: Record<Motion, Drive> = {
  run: {
    frames: 10,
    height: 0.9,
    velocity: v(3.6, -0.35),
    left: [0.13, ANKLE],
    right: [-0.32, 0.25],
    legs: [
      [-28, -17, 12],
      [75, -96, 10],
    ],
    lean: [14, 17],
    twist: [-12, 13],
    arms: [
      [-29, 83, 45, 85],
      [36, 82, -43, 85],
    ],
  },
  slide: {
    frames: 17,
    height: 0.675,
    velocity: v(5.7, -2.25),
    left: [0.64, ANKLE],
    right: [0.24, 0.14],
    legs: [
      [94, -15, -51],
      [103, -125, 27],
    ],
    lean: [-4, -42],
    twist: [-5, 10],
    arms: [
      [26, 62, 64, 27],
      [-33, 68, -55, 32],
    ],
  },
  field: {
    frames: 13,
    height: 0.84,
    velocity: v(1.1, -0.45),
    left: [0.39, ANKLE],
    right: [-0.23, ANKLE],
    legs: [
      [54, -63, 15],
      [13, -85, 47],
    ],
    lean: [12, 20],
    twist: [0, -10],
    arms: [
      [42, 46, 68, 13],
      [28, 77, 55, 39],
    ],
  },
  throw: standingThrow,
  // Same upper body drive from rest, with the right knee under the hip,
  // right toes tucked behind and the left foot planted in front.
  knees: {
    ...standingThrow,
    height: 0.502,
    velocity: v(),
    left: [0.442, ANKLE],
    right: [-0.55, 0.21],
    legs: [
      [91, -98, 7],
      [-14, -93, 49],
    ],
  },
};

interface Motor {
  joint: R.RevoluteImpulseJoint;
  start: number;
  end: number;
  delay: number;
  seconds: number;
}

/** The only external forces are gravity and contacts with the playing
 * surface. Body colliders ignore one another but can all meet the dirt. */
function bake(r: typeof R, motion: Motion, options: Required<Options>) {
  const { strength, ballKg, friction, heightCm, weightKg, bulk, softness } = options;
  // Scale the scene3d rest skeleton and the entire initial stance together.
  // Girth assumes constant density within a bounded range of aspect ratios.
  const size = heightCm / 183;
  const width = Math.max(0.8 * size, Math.min(1.25 * size, Math.sqrt(weightKg / KG / size)));
  // Build is a shape estimate. Shift up to 2% of measured mass between
  // the waist and both pairs of proximal limbs, leaving total mass fixed.
  const muscle = bulk - 2 * Math.max(0, bulk) * softness;
  const shift = 0.02 * muscle;
  const limb = 1 + shift / (2 * (0.1416 + 0.0271));
  const waist = 0.1633 - shift;
  const waistWidth = width * Math.sqrt(waist / 0.1633);
  const frame = size * (1 + 0.07 * bulk);
  const hipOffset = 0.114 * frame;
  const shoulderOffset = 0.213 * frame;
  const thigh = 0.4404 * size;
  const shank = 0.4641 * size;
  const upper = 0.2635 * size;
  const fore = 0.2806 * size;
  const lumbar = 0.22 * size;
  const thorax = 0.249 * size;
  const profile = drives[motion];
  const throwing = motion === "throw" || motion === "knees";
  const world = new r.World(v(0, -G));
  try {
    world.timestep = DT / SUBSTEPS;
    world.numSolverIterations = 4;
    const motors: Motor[] = [];
    const bodies: R.RigidBody[] = [];
    const surface = motion === "slide" ? friction * 0.4 : friction;
    world.createCollider(
      r.ColliderDesc.cuboid(6, 0.1, 2)
        .setTranslation(0, -0.1, 0)
        .setFriction(surface)
        .setCollisionGroups(0x00020001),
    );
    const attach = (body: R.RigidBody, shape: R.ColliderDesc) =>
      world.createCollider(shape.setFriction(surface).setCollisionGroups(0x00010002), body);
    const make = (at: R.Vector, orientation: R.Rotation) => {
      const body = world.createRigidBody(
        r.RigidBodyDesc.dynamic()
          .setTranslation(at.x, at.y, at.z)
          .setRotation(orientation)
          .setLinvel(profile.velocity.x, profile.velocity.y, 0),
      );
      bodies.push(body);
      return body;
    };
    const link = (
      parent: R.RigidBody,
      socket: R.Vector,
      angle: number,
      goal: number,
      limits: [number, number],
      torque: number,
      delay = 0,
      seconds = 0.13,
      axis = flex,
    ) => {
      const body = make(point(parent, socket), turn(parent.rotation(), axis, angle));
      const joint = world.createImpulseJoint(
        r.JointData.revolute(socket, v(), axis),
        parent,
        body,
        true,
      ) as R.RevoluteImpulseJoint;
      joint.setLimits(limits[0] * RAD, limits[1] * RAD);
      // Match the change in gravitational moment (mass × lever arm).
      // No second application of the player's speed or power ratings.
      joint.setMotorMaxForce(torque * strength * (weightKg / KG) * size);
      motors.push({ joint, start: angle, end: goal, delay, seconds });
      return body;
    };
    // Limb mass fractions, centres and radii of gyration from de Leva,
    // Table A1 of doi:10.3390/app10134509. Local long axis is y.
    const segment = (
      body: R.RigidBody,
      length: number,
      radius: number,
      fraction: number,
      com: number,
      radii: Point,
      distribution = 1,
    ) => {
      const kg = weightKg * fraction * distribution;
      const inertia = (k: number) => kg * (k * length) ** 2;
      // Axial inertia scales with girth squared. For a round section each
      // transverse moment receives half the change in axial inertia.
      const girth = width * Math.sqrt(distribution);
      const along = inertia(radii[2]);
      const adjusted = along * (girth / size) ** 2;
      const extra = (adjusted - along) / 2;
      attach(
        body,
        r.ColliderDesc.cuboid(radius * girth, Math.abs(length) / 2, radius * girth)
          .setTranslation(0, length / 2, 0)
          .setMassProperties(
            kg,
            v(0, length * (com - 0.5)),
            v(inertia(radii[0]) + extra, adjusted, inertia(radii[1]) + extra),
            identity,
          ),
      );
    };
    const pelvis = make(v(0, profile.height * size), identity);
    attach(
      pelvis,
      r.ColliderDesc.cuboid(0.12 * width, 0.095 * size, 0.16 * frame).setMass(weightKg * 0.1117),
    );
    const trunk = link(
      pelvis,
      v(),
      -profile.lean[0],
      -profile.lean[1],
      [-59, 49],
      220,
      throwing ? 0.055 : 0,
      0.16,
    );
    attach(
      trunk,
      r.ColliderDesc.cuboid(0.11 * waistWidth, lumbar / 2, 0.14 * waistWidth)
        .setTranslation(0, lumbar / 2, 0)
        .setMass(weightKg * waist),
    );
    const chest = link(
      trunk,
      v(0, lumbar),
      profile.twist[0],
      profile.twist[1],
      [-59, 59],
      178,
      throwing ? 0.05 : 0,
      0.14,
      axial,
    );
    attach(
      chest,
      r.ColliderDesc.cuboid(0.12 * width, thorax / 2, 0.19 * frame)
        .setTranslation(0, thorax / 2, 0)
        .setMass(weightKg * 0.1596),
    );
    // The head follows the upper spine. Its mass and off-axis inertia
    // contribute to both the twist and arrest of the torso.
    const head = attach(
      chest,
      r.ColliderDesc.ball(0.102 * size)
        .setTranslation(0.047 * size, thorax + 0.21 * size, 0)
        .setMass(weightKg * 0.0694),
    );

    const leg = (left: boolean) => {
      const [forward, y] = left ? profile.left : profile.right;
      const x = forward * size;
      const [hipTarget, kneeTarget, ankleTarget] = profile.legs[left ? 0 : 1];
      const h = (profile.height - y) * size;
      const d = Math.hypot(x, h);
      const a = Math.atan2(x, h) + Math.acos((thigh ** 2 + d ** 2 - shank ** 2) / (2 * thigh * d));
      const b = a - Math.acos((d ** 2 - thigh ** 2 - shank ** 2) / (2 * thigh * shank));
      const hip = link(
        pelvis,
        v(0, 0, left ? -hipOffset : hipOffset),
        a / RAD,
        hipTarget,
        [-55, 129],
        270,
      );
      segment(hip, -thigh, 0.075, 0.1416, 0.4095, [0.329, 0.329, 0.149], limb);
      const knee = link(hip, v(0, -thigh), (b - a) / RAD, kneeTarget, [-145, -2], 235);
      // Bear the load at the distal thigh. Putting the kneecap on the
      // lighter shin instead lets the joint compress through the dirt.
      // The adjacent segments already account for the kneecap's mass.
      if (motion === "knees" && !left) {
        attach(
          hip,
          r.ColliderDesc.ball(0.075 * size)
            .setTranslation(0, -thigh, 0)
            .setMass(0),
        );
      }
      segment(knee, -shank, 0.055, 0.0433, 0.4459, [0.255, 0.249, 0.103]);
      const ankle = link(knee, v(0, -shank), Math.min(49, -b / RAD), ankleTarget, [-53, 49], 145);
      attach(
        ankle,
        r.ColliderDesc.cuboid(0.134 * size, 0.047 * size, 0.055 * size)
          .setTranslation(0.051 * size, (0.047 - ANKLE) * size, 0)
          .setMass(0.0137 * weightKg),
      );
      return { knee, ankle };
    };
    const arm = (left: boolean) => {
      const [lift, bend, shoulderGoal, elbowGoal] = profile.arms[left ? 0 : 1];
      const windup = throwing && !left;
      // The throwing arm's neutral axis points up to keep the overhead
      // motion within a single range of the revolute joint.
      const dir = windup ? 1 : -1;
      const shoulder = link(
        chest,
        v(0, thorax, left ? -shoulderOffset : shoulderOffset),
        lift,
        shoulderGoal,
        [-123, 135],
        156,
        windup ? 0.148 : 0.02,
        windup ? 0.112 : 0.15,
      );
      segment(shoulder, dir * upper, 0.047, 0.0271, 0.5772, [0.285, 0.269, 0.158], limb);
      const elbow = link(
        shoulder,
        v(0, dir * upper),
        bend,
        elbowGoal,
        windup ? [-148, -3] : [3, 148],
        92,
        windup ? 0.14 : 0.03,
        windup ? 0.075 : 0.13,
      );
      segment(elbow, dir * fore, 0.04, 0.0162, 0.4574, [0.276, 0.265, 0.121]);
      attach(
        elbow,
        r.ColliderDesc.ball(0.053 * size)
          .setTranslation(0, dir * (fore + 0.068 * size), 0)
          .setMass(weightKg * 0.0061),
      );
      const hand = attach(
        elbow,
        r.ColliderDesc.ball(left ? 0.1 : 0.037)
          .setTranslation(0, dir * (fore + (left ? 0.102 : 0.135) * size), 0)
          .setMass(left ? GLOVE : ballKg),
      );
      return { elbow, hand };
    };
    const lead = leg(true);
    const rear = leg(false);
    const glove = arm(true);
    const ball = arm(false);

    const mass = bodies.reduce((sum, body) => sum + body.mass(), 0);
    const momentum = () => {
      const result = v();
      for (const body of bodies) {
        const speed = body.linvel();
        const kg = body.mass();
        result.x += speed.x * kg;
        result.y += speed.y * kg;
        result.z += speed.z * kg;
      }
      return result;
    };
    let last = momentum();
    const sample = (first = false): BodyFrame => {
      const p = momentum();
      // Whole-body impulse cancels internal motor and joint reactions.
      // Subtract gravity to isolate the player's exchange with the ground.
      const impulse = v(p.x - last.x, p.y - last.y + (first ? 0 : G * DT * mass), p.z - last.z);
      last = p;
      const up = rotate(trunk.rotation(), axial);
      const across = rotate(chest.rotation(), flex);
      const fingertip = ball.hand.translation();
      return {
        pelvis: tuple(pelvis.translation()),
        chest: tuple(point(chest, v(0, thorax))),
        head: tuple(head.translation()),
        kneeL: tuple(lead.knee.translation()),
        kneeR: tuple(rear.knee.translation()),
        footL: tuple(lead.ankle.translation()),
        footR: tuple(rear.ankle.translation()),
        elbowL: tuple(glove.elbow.translation()),
        elbowR: tuple(ball.elbow.translation()),
        handL: tuple(glove.hand.translation()),
        handR: tuple(fingertip),
        velocity: tuple(v(p.x / mass, p.y / mass, p.z / mass)),
        handVelocity: tuple(ball.elbow.velocityAtPoint(fingertip)),
        groundImpulse: tuple(impulse),
        lean: round(Math.atan2(up.x, up.y)),
        twist: round(Math.atan2(across.x, across.z)),
      };
    };
    const frames = [sample(true)];
    for (let i = 1; i <= profile.frames * SUBSTEPS; i++) {
      const t = (i * DT) / SUBSTEPS;
      for (const motor of motors) {
        const u = Math.min(1, Math.max(0, (t - motor.delay) / motor.seconds));
        const target = motor.start + (motor.end - motor.start) * u * u * (3 - 2 * u);
        motor.joint.configureMotorPosition(target * RAD, 18000, 240);
      }
      world.step();
      if (i % SUBSTEPS === 0) frames.push(sample());
    }
    return frames;
  } finally {
    world.free();
  }
}

/** Receives the module already initialized by loadPhysics(). Only the
 * serializable 50 Hz samples go to the engine and the motion sampler. */
export function buildBodyRig(
  r: typeof R,
  {
    strength = 1,
    ballKg = 0.145,
    friction = 0.95,
    heightCm = 183,
    weightKg = KG,
    bulk = 0,
    softness = 0,
  }: Options = {},
): BodyRig {
  const between = (n: number, min: number, max: number) =>
    Number.isFinite(n) && n >= min && n <= max;
  if (
    ![strength, ballKg, friction].every((x) => Number.isFinite(x) && x >= 0) ||
    !between(heightCm, 160, 215) ||
    !between(weightKg, 45, 180) ||
    !between(bulk, -1, 1) ||
    !between(softness, 0, 0.8)
  )
    throw Error("Invalid body parameters");
  const solve = (motion: Motion) =>
    bake(r, motion, { strength, ballKg, friction, heightCm, weightKg, bulk, softness });
  return {
    heightCm,
    massKg: round(weightKg + GLOVE + ballKg),
    stepSeconds: DT,
    grip: friction,
    run: solve("run"),
    slide: solve("slide"),
    field: solve("field"),
    throw: solve("throw"),
    knees: solve("knees"),
  };
}
