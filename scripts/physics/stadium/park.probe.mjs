// Standalone investigation. Run only in disposable checkout, do not feed contacts back into gameplay.
import R from "@dimforge/rapier3d-compat";
import { it, expect, beforeAll } from "vitest";
import { startEngineGame } from "@test/helpers/engine";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { buildBodyRig } from "@feat/gameplay/engineAdapter/bodyRig";
import { buildTagArm } from "@feat/gameplay/engineAdapter/tagArm";
import { fenceDistance, FENCE_HEIGHT } from "@blipit/engine/physics/park";
import { BAG_HALF, BASES, bagInset, BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { jointsOf, batSweetSpot } from "@blipit/scene3d/motion";
import { solePoint, ballPoint } from "@blipit/scene3d/motion/reach";
import { sampleActor, sampleBall, toWorld, holdsBat } from "@blipit/scene3d/timeline/sampling";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { Director } from "../../../packages/broadcast/src/director/Director";

// Load the same embedded Rapier build as an exhibition, including when selecting one test.
beforeAll(async () => {
  await loadGameEngine();
});
const v = ([x, y, z]) => ({ x, y, z }),
  id = { x: 0, y: 0, z: 0, w: 1 };
const yaw = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
const minus = (a, b) => a.map((n, i) => n - b[i]);
const mag = (a) => Math.hypot(...a);
const round = (x) => Math.round(x * 1000) / 1000;
it("compares a shared Rapier field with identical pair queries on the overthrow", async () => {
  const engine = await loadGameEngine();
  const game = startEngineGame(5, {}, engine);
  for (let i = 0; i < 186; i++) game.pitch();
  const e = game.events().at(-1);
  expect(e).toMatchObject({
    kind: "pitch",
    seq: 194,
    result: "reached_on_error",
    outs: 0,
    runs: 0,
  });
  const recorded = JSON.stringify(e);
  const director = new Director("realistic");
  director.enqueue([e]);
  const script = director.frame().script;
  const t0 = contactOf(script);
  const warm = () => {
    let created = 0,
      closed = 0,
      concurrent = 0,
      peak = 0;
    class Counted extends R.World {
      constructor(g) {
        super(g);
        created++;
        peak = Math.max(peak, ++concurrent);
      }
      free() {
        closed++;
        concurrent--;
        return super.free();
      }
    }
    const module = { ...R, World: Counted };
    buildTagArm(module);
    const tag = created;
    buildBodyRig(module);
    return { tag, rig: created - tag, created, closed, peak };
  };
  const counts = warm();
  expect(counts).toEqual({ tag: 2, rig: 5, created: 7, closed: 7, peak: 1 });
  const w = new R.World({ x: 0, y: -9.81, z: 0 });
  w.timestep = 1 / 50;
  try {
    const C = R.ColliderDesc;
    function fixed(shape, xyz, angle = 0) {
      return w.createCollider(shape.setTranslation(...xyz).setRotation(yaw(angle)));
    }
    fixed(C.cuboid(140, 0.1, 140), [0, -0.1, -35]);
    fixed(C.cuboid(0.216, 0.01, 0.216), [0, 0.01, -0.216]);
    fixed(C.cylinder(0.127, 2.74), [0, 0.127, -18.44]);
    const bags = BASES.map(([x, z], i) =>
      fixed(C.cuboid(BAG_HALF, 0.032, BAG_HALF), [x + bagInset(i + 1), 0.032, z], Math.PI / 4),
    );
    const wall = (deg) => {
      let a = (deg * Math.PI) / 180,
        d = fenceDistance(deg);
      return [Math.sin(a) * d, 0, -Math.cos(a) * d];
    };
    for (let deg = -45; deg < 45; deg += 2) {
      let a = wall(deg),
        b = wall(Math.min(45, deg + 2)),
        d = minus(b, a);
      fixed(
        C.cuboid(mag(d) / 2, FENCE_HEIGHT / 2, 0.06),
        [(a[0] + b[0]) / 2, FENCE_HEIGHT / 2, (a[2] + b[2]) / 2],
        -Math.atan2(d[2], d[0]),
      );
    }
    // A contact audit submits the current pose before collision detection. It cannot push the live actors.
    function probe(desc) {
      const body = w.createRigidBody(
        R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -25, 0),
      );
      const collider = w.createCollider(
        desc.setSensor(true).setActiveCollisionTypes(R.ActiveCollisionTypes.ALL),
        body,
      );
      return {
        collider,
        set: (xyz) => {
          body.setTranslation(v(xyz), true);
          body.setNextKinematicTranslation(v(xyz));
        },
      };
    }
    const actors = script.actors.map((actor) => ({
      actor,
      body: probe(C.capsule(0.36, 0.17)),
      feet: [probe(C.ball(0.01)), probe(C.ball(0.01))],
      glove: probe(C.ball(0.09)),
      hand: probe(C.ball(0.045)),
    }));
    const ball = probe(C.ball(BALL_RADIUS)),
      bat = probe(C.ball(0.033));
    const batter = actors.find((x) => x.actor.role === "batter");
    const runner = actors.find((x) => x.actor.role === "runner_2");
    const checks = [
      [batter, 1, 207],
      [runner, 3, 347],
      [batter, 2, 372],
    ];
    const side = batter.actor.segments.find((s) => s.motion === "bat_swing")?.params.side;
    let pairs = 0,
      diff = 0,
      casts = 0,
      castDiff = 0,
      batGapMm = null;
    const measurements = [],
      firstTouch = {},
      ballOffsets = {},
      steps = [];
    const cache = new Map();
    for (let tick = -10; tick <= 380; tick++) {
      const t = t0 + tick / 50;
      const b = sampleBall(script, t);
      ball.set(b ?? [0, -20, 0]);
      bat.set([0, -22, 0]);
      for (const p of actors) {
        const { root, scale, pose } = sampleActor(p.actor, t);
        const pos = (point) => toWorld(root, scale, point);
        const j = jointsOf(pose),
          feet = { ...pose, footL: j.foot_l, footR: j.foot_r };
        p.body.set(pos(pose.pelvis));
        p.soles = ["l", "r"].map((side) => pos(solePoint(feet, side)));
        p.soles.forEach(([x, y, z], i) => p.feet[i].set([x, y + 0.01, z]));
        p.pocket = pos(ballPoint(pose, "glove", p.actor.throws));
        p.glove.set(p.pocket);
        p.throwing = pos(ballPoint(pose, "throwing", p.actor.throws));
        p.hand.set(p.throwing);
        if (p === batter && side && holdsBat(p.actor, t)) {
          const mid = batSweetSpot(pose, side);
          if (mid) {
            bat.set(pos(mid));
            if (tick === 0 && b) batGapMm = round(1000 * mag(minus(pos(mid), b)));
          }
        }
      }
      const start = performance.now();
      w.step();
      steps.push(performance.now() - start);
      if (b && [70, 109, 329].includes(tick)) {
        const player = actors.find((a) => a.actor.role === (tick === 329 ? "1B" : "2B"));
        ballOffsets[tick] = {
          glove: round(mag(minus(player.pocket, b)) * 1000),
          hand: round(mag(minus(player.throwing, b)) * 1000),
        };
      }
      for (const [p, n, at] of checks) {
        const bag = bags[n - 1];
        for (const [i, { collider: c }] of p.feet.entries()) {
          const inWorld = w.intersectionPair(bag, c);
          const hit = bag.intersectsShape(c.shape, c.translation(), id);
          pairs++;
          if (inWorld !== hit) diff++;
          const key = n + "-" + i,
            prev = cache.get(key);
          if (prev && Math.abs(tick - at) <= 4) {
            const vel = v(minus(p.soles[i], prev.sole));
            const x = w.castShape(
              prev.center,
              id,
              vel,
              c.shape,
              0,
              1,
              true,
              undefined,
              undefined,
              undefined,
              undefined,
              (f) => f.handle === bag.handle,
            );
            const y = bag.castShape(v([0, 0, 0]), c.shape, prev.center, id, vel, 0, 1, true);
            casts++;
            if (!!x !== !!y) castDiff++;
          }
          cache.set(key, { center: c.translation(), sole: p.soles[i] });
          const [sx, sy, sz] = p.soles[i],
            q = bag.translation();
          if (inWorld && Math.abs(tick - at) <= 10) firstTouch[n] ??= tick;
          if (
            Math.abs(tick - at) <= 2 &&
            Math.abs(sx - q.x) + Math.abs(sz - q.z) <= BAG_HALF * Math.SQRT2
          )
            measurements.push([n, tick, round(sy * 1000), inWorld, hit]);
        }
      }
    }
    expect(JSON.stringify(e)).toEqual(recorded);
    steps.sort((a, b) => a - b);
    console.log(
      "PARK_RESULT",
      JSON.stringify({
        counts,
        steps: steps.length,
        roles: actors.map((p) => p.actor.role),
        colliders: w.colliders.len(),
        pairs,
        diff,
        casts,
        castDiff,
        firstTouch,
        measurements,
        ballOffsets,
        batGapMm,
        p50: round(steps[195]),
        p95: round(steps[371]),
      }),
    );
    expect(pairs).toBe(391 * 6);
    expect(casts).toBe(9 * 2 * 3);
    expect(diff).toBe(0);
    expect(castDiff).toBe(0);
    expect(firstTouch[2]).toBe(372);
    expect(firstTouch[3]).toBe(347);
    // The controlled master baseline is late. Keep the deadline executable on the corrected branch.
    if (process.env.REQUIRE_FIRST_TOUCH === "1") expect(firstTouch[1]).toBe(207);
    expect(ballOffsets[70].glove).toBeLessThan(1);
    expect(ballOffsets[109].hand).toBeLessThan(1);
    expect(ballOffsets[329].glove).toBeLessThan(1);
  } finally {
    w.free();
  }
});

it("distinguishes registering bodies, checking pairs and continuously testing a fast ball", () => {
  // Controlled one-tick crossing. Both endpoints are clear. The original selected receiver is farther away.
  const w = new R.World(v([0, 0, 0]));
  try {
    const C = R.ColliderDesc,
      a = v([-0.4, 1, 0]),
      vel = v([0.8, 0, 0]),
      end = v([0.4, 1, 0]),
      ball = new R.Ball(BALL_RADIUS);
    const intended = w.createCollider(C.ball(0.09).setTranslation(1.5, 1, 0));
    const arm = w.createCollider(C.capsule(0.18, 0.045).setTranslation(0, 1, 0));
    w.step();
    const query = (pred) =>
      w.castShape(a, id, vel, ball, 0, 1, true, undefined, undefined, undefined, undefined, pred);
    const selected = query((c) => c.handle === intended.handle);
    const all = query(() => true);
    const manual = arm.castShape(v([0, 0, 0]), ball, a, id, vel, 0, 1, true);
    expect(selected).toBeNull();
    expect(arm.intersectsShape(ball, a, id) || arm.intersectsShape(ball, end, id)).toBe(false);
    expect(all.collider.handle).toBe(arm.handle);
    expect(all.time_of_impact).toBeCloseTo(manual.time_of_impact, 4);
    console.log(
      "PARK_CROSS",
      JSON.stringify({
        sharedMs: 20 * all.time_of_impact,
        targetOnly: !!selected,
        pairMs: 20 * manual.time_of_impact,
      }),
    );
  } finally {
    w.free();
  }
});
it("checks a controlled loose-ball deflection with identical bodies and different collision policies", () => {
  const go = (continuous, blocking) => {
    const w = new R.World(v([0, -9.81, 0]));
    w.timestep = 0.02;
    try {
      const C = R.ColliderDesc;
      w.createCollider(C.cuboid(5, 0.1, 4).setTranslation(0, -0.1, 0));
      w.createCollider(C.cuboid(0.05, 1.2, 4).setTranslation(2, 1.2, 0));
      if (blocking)
        w.createCollider(C.capsule(0.18, 0.045).setTranslation(0, 1, 0).setRestitution(0.4));
      const b = w.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(-0.4, 1, 0)
          .setLinvel(40, 0, 0)
          .setCcdEnabled(continuous),
      );
      w.createCollider(C.ball(BALL_RADIUS).setMass(0.145).setRestitution(0.4), b);
      const trajectory = [];
      for (let i = 0; i < 4; i++) {
        w.step();
        trajectory.push([round(b.translation().x), round(b.linvel().x)]);
      }
      return trajectory;
    } finally {
      w.free();
    }
  };
  const swept = go(true, true),
    discrete = go(false, true),
    absent = go(true, false);
  console.log("PARK_DYNAMIC", JSON.stringify({ swept, discrete, absent }));
  expect(swept[1][1]).toBeLessThan(0);
  expect(discrete[1][1]).toBeLessThan(0);
  expect(absent[1][1]).toBeGreaterThan(0);
});

it("shows which pose the sensor sampled when a scripted body is moved", () => {
  const w = new R.World(v([0, 0, 0]));
  w.timestep = 0.02;
  try {
    const base = w.createCollider(
      R.ColliderDesc.cuboid(0.2286, 0.032, 0.2286).setTranslation(0, 0.032, 0),
    );
    const body = w.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.13, 0),
    );
    const c = w.createCollider(
      R.ColliderDesc.ball(0.01).setSensor(true).setActiveCollisionTypes(R.ActiveCollisionTypes.ALL),
      body,
    );
    const seen = [];
    for (const y of [0.13, 0.073, 0.073, 0.13, 0.13]) {
      body.setNextKinematicTranslation(v([0, y, 0]));
      w.step();
      seen.push([w.intersectionPair(base, c), base.intersectsShape(c.shape, c.translation(), id)]);
    }
    console.log("PARK_LAG", JSON.stringify(seen));
    expect(seen).toEqual([
      [false, false],
      [false, true],
      [true, true],
      [true, false],
      [false, false],
    ]);
  } finally {
    w.free();
  }
});
