import type R from "@dimforge/rapier3d-compat";

const RAD = Math.PI / 180;
const STEP_SECONDS = 0.02;
const SUBSTEPS = 4;
const STEPS = 10;
const UPPER = 0.33;
const FOREARM = 0.29;
const BEND = 140;

const axial = (x: number) => ({ x, y: 0, z: 0 });

interface Segment {
  start: R.Vector;
  degrees: number;
  length: number;
  kg: number;
}

interface Hinge {
  parent: R.RigidBody;
  child: R.RigidBody;
  pivot: number;
  socket: number;
  limits: [number, number];
  target: number;
  torque: number;
}

/** Local sweep plane, x toward the tag and y up. The torso drives the shoulder
 * pivot. Both arm segments respond to bounded torques and the load at the wrist.
 * Lengths (m), masses (kg), angles (degrees) and motor settings are model inputs. */
function sweep(rapier: typeof R, skid: boolean): number[] {
  const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
  try {
    world.timestep = STEP_SECONDS / SUBSTEPS;
    world.numSolverIterations = 5;
    const segment = ({ start, degrees, length, kg }: Segment) => {
      const angle = degrees * RAD;
      const x = length * Math.cos(angle);
      const y = length * Math.sin(angle);
      const body = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic()
          .setTranslation(start.x + x / 2, start.y + y / 2, 0)
          .setRotation({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) }),
      );
      world.createCollider(rapier.ColliderDesc.cuboid(length / 2, 0.04, 0.04).setMass(kg), body);
      return { body, end: { x: start.x + x, y: start.y + y, z: 0 } };
    };
    const hinge = ({ parent, child, pivot, socket, limits, target, torque }: Hinge) => {
      const joint = world.createImpulseJoint(
        rapier.JointData.revolute(axial(pivot), axial(socket), { x: 0, y: 0, z: 1 }),
        parent,
        child,
        true,
      ) as R.RevoluteImpulseJoint;
      joint.setContactsEnabled(false);
      joint.setLimits(limits[0] * RAD, limits[1] * RAD);
      joint.setMotorMaxForce(torque);
      joint.configureMotorPosition(target * RAD, 4600, 160);
    };

    const torso = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased());
    const degrees = skid ? -125 : -80;
    const upper = segment({ start: axial(0), degrees, length: UPPER, kg: 2.1 });
    const fore = segment({ start: upper.end, degrees: degrees + BEND, length: FOREARM, kg: 1.4 });
    // A braced wrist carries the hand, glove and ball as one off-centre load.
    const glove = world.createCollider(
      rapier.ColliderDesc.ball(0.115)
        .setTranslation(FOREARM / 2 + 0.135, 0, 0)
        .setMass(0.43 + 0.45 + 0.145),
      fore.body,
    );
    hinge({
      parent: torso,
      child: upper.body,
      pivot: 0,
      socket: -UPPER / 2,
      limits: [-130, 0],
      target: skid ? -38 : -60,
      torque: 120,
    });
    hinge({
      parent: upper.body,
      child: fore.body,
      pivot: UPPER / 2,
      socket: -FOREARM / 2,
      limits: [5, 145],
      target: 22,
      torque: skid ? 52 : 65,
    });

    const gather = glove.translation();
    const samples = [0];
    for (let i = 1; i <= STEPS * SUBSTEPS; i++) {
      // A standing fielder can lean down. A sliding fielder can only reach forward.
      const t = i / (STEPS * SUBSTEPS);
      const lean = t * t * (3 - 2 * t);
      torso.setNextKinematicTranslation({
        x: (skid ? 0.2 : 0.47) * lean,
        y: skid ? 0 : -0.26 * lean,
        z: 0,
      });
      world.step();
      if (i % SUBSTEPS !== 0) continue;
      const point = glove.translation();
      const distance = Math.hypot(point.x - gather.x, point.y - gather.y);
      if (!Number.isFinite(distance)) throw new Error("Invalid tag reach");
      samples.push(Math.round(distance * 1000) / 1000);
    }
    return samples;
  } finally {
    world.free();
  }
}

/** Call after loadPhysics() has initialized Rapier. Only plain cumulative
 * distances in metres from the gathered glove enter the game. Accept the same
 * ESM module as the solver even when this adapter is compiled to CommonJS. */
export function buildTagArm(rapier: typeof R) {
  return { stepSeconds: STEP_SECONDS, standing: sweep(rapier, false), skid: sweep(rapier, true) };
}
