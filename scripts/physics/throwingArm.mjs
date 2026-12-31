/** Experimental right-handed arm following the actual field_throw clip.
 * Compare the authored upper arm and a torque-driven shoulder with the same elbow motor.
 * The wrist is rigid. These tuning constants are hypotheses, not player measurements.
 */
import R from "@dimforge/rapier3d-compat";
import assert from "node:assert/strict";
import { error as reportError, log } from "node:console";
import { Matrix4 as M, Quaternion as Q, Vector3 as V } from "three";

import {
  ballPoint,
  getMotionInfo,
  jointsOf,
  sampleMotion,
} from "../../packages/scene3d/src/motion/index.ts";
const release = getMotionInfo("field_throw").markers.release;
const pose = (t) => sampleMotion("field_throw", t, { side: "R" });
const v = ({ x, y, z }) => new V(x, y, z);
const q = ({ x, y, z, w }) => new Q(x, y, z, w).normalize();
const X = new V(1, 0, 0),
  Z = new V(0, 0, 1),
  origin = new V();
const rad = Math.PI / 180,
  deg = 1 / rad;
const cache = new Map();
function goal(t) {
  const key = t.toFixed(9);
  if (cache.has(key)) return cache.get(key);
  const body = pose(t),
    joints = jointsOf(body);
  const shoulder = new V(...joints.upperarm_r),
    elbow = new V(...joints.lowerarm_r);
  const wrist = new V(...joints.hand_r),
    ball = new V(...ballPoint(body, "throwing"));
  const upper = elbow.clone().sub(shoulder),
    lower = wrist.clone().sub(elbow);
  const L = upper.length(),
    F = lower.length();
  const normal = upper.clone().cross(lower).normalize();
  const frame = (a) =>
    new Q().setFromRotationMatrix(
      new M().makeBasis(a.clone().normalize(), normal.clone().cross(a).normalize(), normal),
    );
  const ref = {
    shoulder,
    elbow,
    wrist,
    ball,
    L,
    F,
    upper: frame(upper),
    lower: frame(lower),
    bend: upper.angleTo(lower),
  };
  cache.set(key, ref);
  return ref;
}

// Dynamic upper arm and forearm, or a driven upper arm with a dynamic elbow.
// Segment masses, drive gains, caps and limits are uncalibrated test inputs.
// Angles in degrees, angular speeds rad/s, velocities m/s, time seconds.
// After release the 145g point mass is ballistic with only gravity acting.
function simulate(hz, tight = false, guided = false) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.numSolverIterations = 8;
  const start = goal(0),
    { L, F } = start;
  const anchor = world.createRigidBody(
    R.RigidBodyDesc.kinematicPositionBased().setTranslation(...start.shoulder.toArray()),
  );
  const rod = (a, b, rotation, length, mass, driven = false) => {
    const center = a.clone().lerp(b, 0.5);
    const body = world.createRigidBody(
      (driven ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.dynamic())
        .setTranslation(...center.toArray())
        .setRotation(rotation)
        .setCanSleep(false),
    );
    world.createCollider(R.ColliderDesc.cuboid(length / 2, 0.036, 0.036).setMass(mass), body);
    return body;
  };
  const arm = rod(start.shoulder, start.elbow, start.upper, L, 2, guided);
  const fore = rod(start.elbow, start.wrist, start.lower, F, 1.5);
  const axial = (n) => new V(n, 0, 0);
  const shoulder = guided
    ? null
    : world.createImpulseJoint(R.JointData.spherical(origin, axial(-L / 2)), anchor, arm, true);
  const elbow = world.createImpulseJoint(
    R.JointData.revolute(axial(L / 2), axial(-F / 2), Z),
    arm,
    fore,
    true,
  );
  elbow.setContactsEnabled(false);
  const [lo, hi] = tight ? [45, 145] : [5, 145];
  elbow.setLimits(lo * rad, hi * rad);
  // On the installed 0.21.0 CJS build the spherical descriptor produces
  // a GenericImpulseJoint without angular motor methods. Use a physical torque.
  if (hz === 50 && shoulder)
    log(
      "shoulder",
      R.JointType[shoulder.type()],
      "motor API",
      typeof shoulder.configureMotorVelocity,
    );
  elbow.setMotorMaxForce(80);
  const angle = () => {
    const rel = q(arm.rotation()).invert().multiply(q(fore.rotation()));
    return Math.atan2(2 * rel.z * rel.w, rel.w ** 2 - rel.z ** 2);
  };
  const point = (body, x) =>
    axial(x).applyQuaternion(q(body.rotation())).add(v(body.translation()));
  const fingertip = (ref) =>
    ref.ball
      .clone()
      .sub(ref.wrist)
      .applyQuaternion(ref.lower.clone().invert())
      .applyQuaternion(q(fore.rotation()))
      .add(point(fore, F / 2));
  const stats = {
    hz,
    guided,
    lo,
    hi,
    peakShoulder: 0,
    peakElbow: 0,
    minBend: Infinity,
    maxBend: -Infinity,
    worstJointMM: 0,
    peakWristMM: 0,
    holdDriftMM: 0,
  };
  let shot,
    released,
    held,
    sumSq = 0,
    count = 0,
    t = 0;
  const trace = [];
  const duration = getMotionInfo("field_throw").duration;
  // Split the one step that would straddle the authored marker (e.g. 50 Hz).
  while (t < 1.9 - 1e-10) {
    const end = Math.min((Math.floor(t * hz + 1e-8) + 1) / hz, released ? 1.9 : release);
    const dt = end - t,
      ref = goal(Math.min(end, duration));
    world.timestep = dt;
    anchor.setNextKinematicTranslation(ref.shoulder);
    if (guided) {
      // Hybrid control. Author the upper arm and let the real elbow respond.
      arm.setNextKinematicTranslation(ref.shoulder.clone().lerp(ref.elbow, 0.5));
      // q and -q describe the same pose. Keep them in the same hemisphere for
      // Rapier to derive continuous kinematic velocities between poses.
      const targetQ = ref.upper;
      const { x, y, z, w } = targetQ;
      arm.setNextKinematicRotation(
        q(arm.rotation()).dot(targetQ) < 0 ? new Q(-x, -y, -z, -w) : targetQ,
      );
    } else {
      const delta = (now, before) => {
        const diff = now.clone().multiply(before.clone().invert());
        const axis = new V(diff.x, diff.y, diff.z);
        const arc = 2 * Math.atan2(axis.length(), Math.abs(diff.w)) * Math.sign(diff.w);
        return axis.normalize().multiplyScalar(arc);
      };
      const prev = goal(Math.min(t, duration));
      const w = delta(ref.upper, prev.upper)
        .multiplyScalar(1 / dt)
        .addScaledVector(delta(prev.upper, q(arm.rotation())), 30)
        .clampLength(0, 90);
      // Bounded proportional/derivative driver. Approximate inertia about the
      // shoulder with both segment centres and rods. Reduce gains at large dt.
      const spin = w.clone().sub(v(arm.angvel()));
      const inertia = (r, vec) =>
        vec.clone().multiplyScalar(r.lengthSq()).addScaledVector(r, -r.dot(vec));
      const moment = (rod, length) => {
        const r = v(rod.translation()).sub(v(anchor.translation()));
        const axis = X.clone().applyQuaternion(q(rod.rotation()));
        return inertia(r, spin)
          .addScaledVector(inertia(axis, spin), length ** 2 / 12)
          .addScaledVector(spin, 0.0009)
          .multiplyScalar(rod.mass());
      };
      const impulse = moment(arm, L)
        .add(moment(fore, F))
        .multiplyScalar(1 - Math.exp(-120 * dt))
        .clampLength(0, 120 * dt);
      arm.applyTorqueImpulse(impulse, true);
    }
    const target = Math.max(-45, Math.min(45, (ref.bend - angle()) / dt));
    elbow.configureMotorVelocity(target, 500);
    world.step();
    t = end;
    const bend = angle() * deg;
    const wrist = point(fore, F / 2);
    const poseError = 1000 * wrist.distanceTo(ref.wrist);
    const elbowVelocity = v(fore.angvel()).sub(v(arm.angvel())).length();
    stats.minBend = Math.min(stats.minBend, bend);
    stats.maxBend = Math.max(stats.maxBend, bend);
    stats.peakShoulder = Math.max(stats.peakShoulder, v(arm.angvel()).length());
    stats.peakElbow = Math.max(stats.peakElbow, elbowVelocity);
    stats.worstJointMM = Math.max(
      stats.worstJointMM,
      1000 * point(arm, -L / 2).distanceTo(ref.shoulder),
      1000 * point(arm, L / 2).distanceTo(point(fore, -F / 2)),
    );
    if (t <= duration) {
      stats.peakWristMM = Math.max(stats.peakWristMM, poseError);
      sumSq += poseError ** 2;
      count++;
    }
    if (t >= 1.65) {
      held ??= wrist;
      stats.holdDriftMM = Math.max(stats.holdDriftMM, 1000 * wrist.distanceTo(held));
    }
    if (!released && t === release) {
      const hand = fingertip(ref);
      // Velocity of a rigid grip. No independent wrist snap or finger impulse.
      const velocity = v(fore.velocityAtPoint(hand));
      released = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(...hand.toArray())
          .setLinvel(...velocity.toArray())
          .setAdditionalMass(0.145),
      );
      const reference = goal(t + 0.001)
        .ball.clone()
        .sub(goal(t - 0.001).ball)
        .divideScalar(0.002);
      shot = {
        at: t,
        directionErrorDeg: velocity.angleTo(reference) * deg,
        vy: velocity.y,
        ballErrorMM: 1000 * hand.distanceTo(ref.ball),
        speed: velocity.length(),
        bend,
        omega: v(arm.angvel()).length(),
        wristErrorMM: poseError,
      };
    }
    if (released && t >= release + 0.1 && shot.fallError === undefined) {
      shot.fallError = Math.abs(v(released.linvel()).y - shot.vy + 9.81 * (t - release));
      assert(shot.fallError < 0.001);
    }
    trace.push(...wrist.toArray(), bend, ...(released ? v(released.translation()).toArray() : []));
  }
  world.free();
  assert(trace.every(Number.isFinite));
  return { trace, stats: { ...stats, rmsWristMM: Math.sqrt(sumSq / count), ...shot } };
}
(async () => {
  await R.init();
  assert.equal(R.version(), "0.21.0");
  const g = goal(release);
  const refSpeed = goal(release + 0.001).ball.distanceTo(goal(release - 0.001).ball) / 0.002;
  log("clamp test starts at", goal(0).bend * deg);
  log(
    R.version(),
    "release",
    release,
    "target bend",
    g.bend * deg,
    "metres",
    g.L,
    g.F,
    "2ms speed",
    refSpeed,
  );
  for (const [rate, tight, guided] of [
    [50, false],
    [60, false],
    [120, false],
    [240, false],
    [120, true],
    [60, false, true],
    [120, false, true],
    [240, false, true],
  ]) {
    const a = simulate(rate, tight, guided),
      b = simulate(rate, tight, guided);
    assert.deepStrictEqual(a, b);
    assert.equal(a.stats.at, release);
    if (guided && rate === 120) assert(a.stats.worstJointMM < 1);
    assert(a.stats.minBend >= a.stats.lo - 1 && a.stats.maxBend <= a.stats.hi + 1);
    log(JSON.stringify(a.stats, (_, v) => (typeof v === "number" ? +v.toFixed(3) : v)));
  }
  log("All repeats exactly equal.");
})().catch((e) => {
  reportError(e.stack?.slice(0, 700));
  process.exitCode = 1;
});
