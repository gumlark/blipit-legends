/** Bench measurements, not an alternate gameplay path. Run with yarn check:rapier.
 * Lengths in m, mass in kg, time in s and angular rates in rad/s.
 */
import R from "@dimforge/rapier3d-compat";
import assert from "node:assert/strict";
import { log } from "node:console";

import {
  BALL_MASS,
  BAT,
  RADIUS,
  rebound,
  scale,
  SWEET,
} from "../../packages/engine/src/physics/impact.ts";
import { acceleration, airAt } from "../../packages/engine/src/physics/pitchFlight3d.ts";

await R.init();
const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
const close = (actual, expected, tolerance) =>
  assert(
    Math.abs(actual - expected) < tolerance,
    `${actual} expected ${expected} +/- ${tolerance}`,
  );
const sphere = (world, velocity = v(), spin = v()) => {
  const b = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setCanSleep(false)
      .setLinvel(velocity.x, velocity.y, velocity.z)
      .setAngvel(spin),
  );
  world.createCollider(R.ColliderDesc.ball(RADIUS).setMass(BALL_MASS), b);
  return b;
};
const spinControls = () => {
  for (const hz of [120, 400, 800, 2000]) {
    const w = new R.World(v());
    w.timestep = 1 / hz;
    try {
      const ball = sphere(w);
      const spin = [];
      for (const rate of [-500, -300, 300, 500]) {
        ball.setAngvel(v(rate), true);
        for (let i = 0; i < hz / 4; i++) w.step();
        const result = ball.angvel().x;
        spin.push(result.toFixed(2));
        if (hz >= 800) close(result, rate, 0.25);
      }
      ball.setAngvel(v(), true);
      ball.setLinvel(v(), true);
      ball.applyImpulseAtPoint(v(0, 0, 1), v(0, RADIUS, 0), true);
      close(ball.linvel().z, 1 / BALL_MASS, 1e-5);
      close(ball.angvel().x, 1 / (0.4 * BALL_MASS * RADIUS), 1e-3);
      log(
        hz,
        "vacuum",
        spin.join(","),
        "impulse",
        ball.linvel().z.toFixed(5),
        ball.angvel().x.toFixed(4),
      );
    } finally {
      w.free();
    }
  }
};

// Replace the external force each step. The baseball acceleration function includes gravity.
const pitch = (spin, wind) => {
  const w = new R.World(v());
  w.timestep = 1 / 800;
  try {
    const ball = sphere(w, v(0, 0, 42), v(spin));
    ball.setTranslation(v(0, 1.85, -17), true);
    const run = (world, body) => {
      for (let i = 0; i < 160; i++) {
        const a = acceleration(body.linvel(), body.translation().y, {
          windX: wind,
          windZ: 0,
          densityFactor: airAt(22),
          spin: body.angvel(),
        });
        body.resetForces(true);
        body.addForce(scale(a, BALL_MASS), true);
        world.step();
      }
      return [body.translation(), body.linvel(), body.angvel()];
    };
    run(w, ball);
    const restored = R.World.restoreSnapshot(w.takeSnapshot());
    try {
      const result = run(w, ball);
      assert.deepEqual(result, run(restored, restored.getRigidBody(ball.handle)));
      return result[0];
    } finally {
      restored.free();
    }
  } finally {
    w.free();
  }
};

spinControls();
const up = pitch(-250, 0),
  plain = pitch(0, 0),
  down = pitch(250, 0);
assert(up.y > plain.y && plain.y > down.y);
assert(pitch(0, 8).x > plain.x && pitch(0, -8).x < plain.x);
log("Height after 0.4 s, backspin / straight / topspin", up.y, plain.y, down.y);

// Change the phase of first contact within one step without changing the intended relative speed.
const radius = 0.033,
  total = radius + RADIUS;
const transverse = BAT.knobInertia - BAT.mass * BAT.balance ** 2;
const inertia = v(transverse, BAT.mass * 0.0231 ** 2, transverse);
function trial({
  dt,
  at = SWEET,
  tilt = 0,
  mode = "dynamic",
  phase = 0.4,
  friction = 0.15,
  spin = 0,
  omega = 0,
}) {
  // Compare one translating barrel first. The rotating case also includes the velocity of the surface at the contact point.
  const world = new R.World(v());
  try {
    world.timestep = dt;
    world.maxCcdSubsteps = 4;
    const restitution = 0.452 / (1 + ((at - SWEET) / 0.13) ** 2);
    const tune = (c) => c.setRestitution(restitution).setFriction(friction);
    const arm = at - BAT.balance;
    const normal = v(Math.sin(tilt), 0, -Math.cos(tilt));
    const relativeSpeed = 70;
    const contactZ = normal.z * total;
    const surface = v(0, -omega * normal.z * radius, -32);
    const point = v(normal.x * radius, arm, normal.z * radius);
    const incoming = { velocity: v(0, 0, 38), spin: v(spin) };
    const response = rebound(incoming, { surfaceVelocity: surface, normal, point }, at, radius);
    const desc =
      mode === "dynamic" ? R.RigidBodyDesc.dynamic() : R.RigidBodyDesc.kinematicVelocityBased();
    const bat = world.createRigidBody(
      desc
        .setLinvel(0, 0, -32 - omega * arm)
        .setAngvel(v(omega))
        .setCcdEnabled(true),
    );
    world.createCollider(
      tune(R.ColliderDesc.capsule((BAT.length - radius - 0.56) / 2, radius))
        .setTranslation(0, (BAT.length - radius + 0.56) / 2 - BAT.balance, 0)
        .setMassProperties(
          BAT.mass,
          v(0, BAT.balance - (BAT.length - radius + 0.56) / 2, 0),
          inertia,
          { w: 1, x: 0, y: 0, z: 0 },
        ),
      bat,
    );
    const ball = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(normal.x * total, arm, contactZ - phase * dt * relativeSpeed)
        .setLinvel(0, 0, 38)
        .setAngvel(incoming.spin)
        .setCcdEnabled(true),
    );
    world.createCollider(tune(R.ColliderDesc.ball(RADIUS)).setMass(BALL_MASS), ball);
    for (let i = 0; i < Math.max(8, Math.ceil(0.002 / dt)); i++) world.step();
    if (mode === "dynamic") close(bat.mass(), BAT.mass, 1e-5);
    const final = ball.linvel(),
      s = ball.angvel(),
      delta = bat.linvel().z + 32 + omega * arm;
    return {
      speed: Math.hypot(final.x, final.y, final.z),
      spray: (180 / Math.PI) * Math.atan2(final.x, -final.z),
      spin: Math.hypot(s.x, s.y, s.z),
      gain: delta,
      momentumError: (final.z - 38) * BALL_MASS + BAT.mass * delta,
      ref: response.speed,
      refSpray: response.spray,
      refSpin: Math.hypot(...response.spin),
    };
  } finally {
    world.free();
  }
}
for (const [name, config] of Object.entries({
  center: {},
  fixed: { mode: "kinematic" },
  inside: { at: 0.61 },
  end: { at: 0.79 },
  glance: { tilt: 0.34 },
  glancingSpin: { tilt: 0.34, spin: 210, omega: -46 },
})) {
  for (const hz of [400, 2000, 10000]) {
    const q = Array.from({ length: 10 }, (_, i) =>
        trial({ ...config, dt: 1 / hz, phase: (i + 0.5) / 10 }),
      ),
      first = q[0];
    if (name === "center" && hz >= 2000)
      for (const result of q) {
        close(result.speed, result.ref, 0.03);
        close(result.momentumError, 0, 0.001);
      }
    const show = (k) =>
      [Math.min(...q.map((r) => r[k])), Math.max(...q.map((r) => r[k]))]
        .map((r) => r.toFixed(2))
        .join("..");
    log(
      name,
      hz,
      "exit",
      show("speed"),
      first.ref,
      "direction",
      show("spray"),
      first.refSpray,
      "spin",
      show("spin"),
      first.refSpin.toFixed(1),
      "recoil",
      show("gain"),
      "p",
      show("momentumError"),
    );
  }
}
// Flat patches. The moving slab tests arrival only. No possession is awarded.
function surface({
  hz,
  phase,
  speed,
  drag = 0,
  spin = 0,
  e = 0,
  depth = 0.15,
  move = 0,
  glove = false,
  offset = 0,
}) {
  const world = new R.World(v());
  try {
    world.timestep = 1 / hz;
    world.maxCcdSubsteps = 4;
    const tune = (c) => c.setRestitution(e).setFriction(0.4);
    const obj = world.createRigidBody(
      move
        ? R.RigidBodyDesc.kinematicVelocityBased().setLinvel(0, 0, move)
        : R.RigidBodyDesc.fixed(),
    );
    world.createCollider(
      tune(
        R.ColliderDesc.cuboid(glove ? 0.12 : 5, glove ? 0.12 : 5, depth / 2).setTranslation(
          0,
          0,
          depth / 2,
        ),
      ),
      obj,
    );
    const ball = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(offset, 0, -RADIUS - (phase * (speed - move)) / hz)
        .setLinvel(drag, 0, speed)
        .setAngvel(v(0, spin, 0))
        .setCcdEnabled(true),
    );
    world.createCollider(tune(R.ColliderDesc.ball(RADIUS)).setMass(BALL_MASS), ball);
    let touched = false;
    for (let i = 0; i < Math.ceil(0.04 * hz); i++) {
      world.step();
      touched ||= ball.linvel().z < speed - 0.01;
    }
    const final = ball.linvel(),
      s = ball.angvel(),
      at = ball.translation();
    return {
      touched,
      relative: final.z - move,
      side: final.x,
      spin: s.y,
      offset: at.x,
      depth: at.z - move * 0.04,
    };
  } finally {
    world.free();
  }
}
for (const [name, config] of Object.entries({
  wall: { speed: 42, e: 0.38 },
  thin: { speed: 42, e: 0.38, depth: 0.01 },
  wallCut: { speed: 32, e: 0.38, drag: 15, spin: 200 },
  grass: { speed: 10, e: 0.4 },
  dirt: { speed: 10, e: 0.55 },
  glove: { speed: 38, glove: true, move: 2, depth: 0.02 },
  gloveSlice: { speed: 38, glove: true, move: 2, drag: 12, spin: 120, depth: 0.02 },
  gloveNearMiss: { speed: 38, glove: true, move: 2, depth: 0.02, offset: 0.16 },
})) {
  for (const hz of [120, 400, 2000]) {
    const q = Array.from({ length: 32 }, (_, i) =>
      surface({ ...config, hz, phase: (i + 0.5) / 32 }),
    );
    if (["wall", "thin", "grass", "dirt"].includes(name))
      for (const result of q) close(result.relative, -config.speed * config.e, 0.01);
    const show = (k) =>
      [Math.min(...q.map((r) => r[k])), Math.max(...q.map((r) => r[k]))]
        .map((r) => r.toFixed(2))
        .join("..");
    log(
      name,
      hz,
      "disturbed",
      q.filter((r) => r.touched).length,
      "/32",
      show("relative"),
      show("side"),
      show("spin"),
      show("offset"),
      show("depth"),
    );
  }
}
// An open pocket with a fixed rim. It has no fingers, closure or active yield.
const stepPocket = (hz, offset, speed, phase) => {
  const w = new R.World(v(0, -9.81, 0));
  w.timestep = 1 / hz;
  w.maxCcdSubsteps = 4;
  try {
    const n = 9,
      mid = (n * n - 1) / 2,
      vertices = [],
      faces = [],
      pinned = [];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = (2 * i) / (n - 1) - 1,
          y = (2 * j) / (n - 1) - 1,
          k = j * n + i;
        vertices.push(x * 0.12, y * 0.12, 0.08 * (1 - x * x) * (1 - y * y));
        if (!i || !j || i === n - 1 || j === n - 1) pinned.push(k);
        if (i && j) faces.push(k - n - 1, k - 1, k, k - n - 1, k, k - n);
      }
    const desc = R.SoftBodyDesc.trimesh(new Float32Array(vertices), new Uint32Array(faces));
    if (!desc) throw Error("no surface");
    desc
      .setMass(0.25)
      .setPinnedParticles(pinned)
      .setParticleRadius(0.003)
      .setSoftness(300, 1)
      .setLinearDamping(15);
    const cloth = w.createSoftBody(desc);
    const b = w.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(offset, 0, -0.15 - (phase * speed) / hz)
        .setLinvel(0, 0, speed)
        .setCcdEnabled(true),
    );
    w.createCollider(
      R.ColliderDesc.ball(RADIUS).setMass(BALL_MASS).setFriction(0.45).setRestitution(0),
      b,
    );
    let dent = 0,
      maxz = 0,
      slowest = speed;
    for (let i = 0; i < Math.ceil(0.06 * hz); i++) {
      w.step();
      const dz = cloth.particlePosition(mid).z - 0.08;
      dent = Math.max(dent, dz);
      maxz = Math.max(maxz, b.translation().z);
      slowest = Math.min(slowest, b.linvel().z);
    }
    return { dent, maxz, slowest, x: b.translation().x, z: b.translation().z, exit: b.linvel().z };
  } finally {
    w.free();
  }
};
for (const hz of [400, 800, 2000])
  for (const x of [0, 0.09, 0.16]) {
    const start = performance.now(),
      runs = Array.from({ length: 6 }, (_, i) => stepPocket(hz, x, 38, i / 6));
    assert(runs.every((row) => Object.values(row).every(Number.isFinite)));
    const span = (k) =>
      [Math.min(...runs.map((r) => r[k])), Math.max(...runs.map((r) => r[k]))]
        .map((n) => n.toFixed(3))
        .join("..");
    log(
      "pocket",
      hz,
      x,
      "ms",
      ((performance.now() - start) / runs.length).toFixed(1),
      "dent",
      span("dent"),
      "z",
      span("z"),
      "exit",
      span("exit"),
      "deepest",
      span("maxz"),
    );
  }

// Small free hem, pinned along a moving shoulder seam. It must never steer a ball.
function jersey(hz) {
  const w = new R.World(v(0, -9.81));
  w.timestep = 1 / hz;
  try {
    const n = 7,
      pins = Array.from({ length: n }, (_, i) => i);
    const patch = w.createSoftBody(
      R.SoftBodyDesc.cloth(v(-0.1, 0.55), v(0.2 / (n - 1)), v(0, -0.04), n, n)
        .setPinnedParticles(pins)
        .setMass(0.03)
        .setNoSurfaceCollider()
        .setLinearDamping(4),
    );
    const ball = sphere(w, v(0, 0, 40));
    ball.setTranslation(v(0, 0.42, -0.5), true);
    const seam = pins.map((i) => patch.particlePosition(i));
    let lag = 0,
      pinError = 0;
    for (let tick = 1; tick <= hz / 2; tick++) {
      const z = 0.04 * Math.sin((4 * Math.PI * tick) / hz);
      for (const i of pins) patch.setParticleKinematicTarget(i, { ...seam[i], z });
      w.step();
      pinError = Math.max(pinError, Math.abs(patch.particlePosition(3).z - z));
      lag = Math.max(lag, Math.abs(patch.particlePosition(n * (n - 1) + 3).z - z));
      close(ball.linvel().z, 40, 1e-4);
    }
    assert(lag > 0 && lag < 0.24 && pinError < 0.001);
    return { lag, pinError };
  } finally {
    w.free();
  }
}
for (const hz of [60, 120, 240]) {
  const result = jersey(hz);
  assert.deepEqual(jersey(hz), result);
  log("hem", hz, result);
}

// Separate time-of-impact queries from speculative solver impulses.
// Along z the nearest glove edge is x=0.12. Relative closing speed is 36 m/s.
function gloveEdge() {
  const ball = new R.Ball(RADIUS),
    glove = new R.Cuboid(0.12, 0.12, 0.01);
  const q = { x: 0, y: 0, z: 0, w: 1 };
  for (const gap of [-0.0032, -0.0005, 0.0005, 0.0032]) {
    const edge = RADIUS + gap;
    let touched = 0,
      maxError = 0;
    for (let i = 0; i < 32; i++) {
      const start = 0.06 + (0.02 * i) / 32;
      const hit = ball.castShape(
        v(0.12 + edge, 0, -start),
        q,
        v(0, 0, 38),
        glove,
        v(0, 0, 0.01),
        q,
        v(0, 0, 2),
        0,
        0.005,
        true,
      );
      if (hit) {
        touched++;
        if (gap < 0) {
          const entry = (start - Math.sqrt(RADIUS ** 2 - edge ** 2)) / 36;
          maxError = Math.max(maxError, Math.abs(hit.time_of_impact - entry));
        }
      }
    }
    log("glove edge", gap, "contacts", touched, "of 32", "worst time error in seconds", maxError);
    assert.equal(touched, gap < 0 ? 32 : 0);
    assert(maxError < 0.0001);
  }
}
gloveEdge();
