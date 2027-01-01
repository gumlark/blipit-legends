import R, { type World } from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";

import { pushOf } from "./contact";
import { attachLayer, meet, type Moving } from "./index";

beforeAll(() => R.init());

// Two opposed links. Each can hit the other and the field, but its own
// skin and bone must never try to repel each other.
const link = (world: World, v: number, opposite = false, x = 0) => {
  const groups = opposite ? 0x10002 : 0x20001;
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(x, 0, opposite ? 0.4 : 0)
      .setRotation(opposite ? { x: 0, y: 1, z: 0, w: 0 } : { x: 0, y: 0, z: 0, w: 1 })
      .setLinvel(0, 0, v),
  );
  const core = world.createCollider(
    R.ColliderDesc.cuboid(0.15, 0.12, 0.095).setMass(20).setCollisionGroups(groups),
    body,
  );
  const tissue = attachLayer(R, world, core, {
    base: { position: { x: 0, y: 0, z: 0.095 } },
    halfWidth: 0.14,
    halfHeight: 0.11,
    thickness: 0.04,
    mass: 2,
    frequency: 32,
    damping: 1,
    groups,
  });
  return { body, core, tissue, skin: tissue.meshCollider(0)! };
};

// A soft pair has no rigid contact manifolds in Rapier 0.36. Measure
// the change across both links, including the mass in their particles.
const momentum = ({ body, tissue }: ReturnType<typeof link>) => {
  let p = body.mass() * body.linvel().z;
  for (let i = 0; i < tissue.numParticles(); i++)
    p += tissue.particleMass(i) * tissue.particleVelocity(i).z;
  return p;
};

function approach(mode: "touch" | "apart" | "no skin") {
  const world = new R.World({ x: 0, y: 0, z: 0 });
  const events = new R.EventQueue(true);
  try {
    world.timestep = 1 / 480;
    const a = link(world, 3);
    const b = link(world, -3, true, mode === "apart" ? 0.42 : 0);
    a.skin.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
    if (mode === "no skin") {
      a.skin.setCollisionGroups(0);
      b.skin.setCollisionGroups(0);
    }
    // The gap between surfaces closes after 0.130 / 6 seconds. The
    // opposite hard core is another 40 mm back. Stop before it can help.
    let possible = Infinity;
    let first = Infinity;
    let atFirst = 0;
    for (let i = 0; i < 12; i++) {
      world.step(events);
      // Only these two links exist. No gravity, floor, motors or third
      // body. The loss of forward momentum can only go to the other link.
      events.drainCollisionEvents((u, v, started) => {
        expect([u, v]).toContain(a.skin.handle);
        expect([u, v]).toContain(b.skin.handle);
        if (started) possible = Math.min(possible, i);
      });
      const loss = 60 - momentum(a);
      const gain = momentum(b) + 60;
      expect(loss).toBeCloseTo(gain, 2);
      if (loss > 0.001 && first === Infinity) {
        first = i;
        atFirst = loss;
      }
      for (const [u, v] of [
        [a.core, b.core],
        [a.core, b.skin],
        [b.core, a.skin],
      ] as const) {
        expect(pushOf(world, u, v)).toBe(0);
      }
    }
    return { a: momentum(a), b: momentum(b), possible, first, atFirst };
  } finally {
    events.free();
    world.free();
  }
}

it("transfers momentum between two players' soft layers before a hard part can push", () => {
  const { a, b, possible, first, atFirst } = approach("touch");
  // A predictive contact event can precede an actual load. No early hit.
  expect(possible).toBeLessThan(first);
  expect(first / 480).toBeLessThan(0.13 / 6);
  expect((first + 1) / 480).toBeGreaterThanOrEqual(0.13 / 6);
  expect(atFirst).toBeGreaterThan(0);
  expect(a).toBeGreaterThan(0);
  expect(a).toBeLessThan(59);
  expect(a + b).toBeCloseTo(0, 2);
  expect(60 - a).toBeGreaterThan(atFirst);
  for (const mode of ["apart", "no skin"] as const) {
    const { a: left, b: right, possible, first, atFirst } = approach(mode);
    expect(possible).toBe(Infinity);
    expect(first).toBe(Infinity);
    expect(atFirst).toBe(0);
    expect(left).toBeCloseTo(60, 3);
    expect(right).toBeCloseTo(-60, 3);
  }
});

it("the layer brakes on a wall before the rigid core arrives", () => {
  const world = new R.World({ x: 0, y: 0, z: 0 });
  try {
    world.timestep = 1 / 480;
    const part = link(world, 3);
    const wall = world.createCollider(R.ColliderDesc.cuboid(1, 1, 0.1).setTranslation(0, 0, 0.4));
    let hit = 0;
    for (let i = 0; i < 32; i++) {
      world.step();
      hit += pushOf(world, part.skin, wall);
      expect(pushOf(world, part.core, wall)).toBe(0);
    }
    expect(hit).toBeGreaterThan(0);
    expect(momentum(part)).toBeLessThan(59);
    expect(60 - momentum(part)).toBeCloseTo(hit, 3);
  } finally {
    world.free();
  }
});

// A rigid control with the same velocity and mass isolates the event
// queue from the two deformable cases. Only this pair has rigid contacts.
it("agrees with the force event for two rigid colliders", () => {
  const world = new R.World({ x: 0, y: 0, z: 0 });
  const events = new R.EventQueue(true);
  try {
    world.timestep = 1 / 480;
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setLinvel(0, 0, 3));
    const core = world.createCollider(
      R.ColliderDesc.cuboid(0.15, 0.12, 0.095)
        .setMass(20)
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS),
      body,
    );
    const wall = world.createCollider(R.ColliderDesc.cuboid(1, 1, 0.1).setTranslation(0, 0, 0.4));
    let hit = 0;
    let reported = 0;
    for (let i = 0; i < 45; i++) {
      world.step(events);
      events.drainContactForceEvents((event) => {
        const pair = [event.collider1(), event.collider2()];
        expect(pair).toContain(core.handle);
        expect(pair).toContain(wall.handle);
        reported += event.totalForceMagnitude() * world.timestep;
      });
      hit += pushOf(world, core, wall);
    }
    expect(hit).toBeGreaterThan(0);
    expect(reported).toBeGreaterThan(0);
    expect(reported).toBeCloseTo(hit, 3);
    expect(20 * (3 - body.linvel().z)).toBeCloseTo(hit, 3);
  } finally {
    events.free();
    world.free();
  }
});

it.each(["ball", "bat"] as const)(
  "the %s sweep and the first physical push agree within a step",
  (kind) => {
    const world = new R.World({ x: 0, y: 0, z: 0 });
    try {
      world.timestep = 1 / 4000;
      const part = link(world, 0);
      const bat = kind === "bat";
      const radius = bat ? 0.032 : 0.0368;
      const position = { x: 0, y: 0, z: 0.42 };
      const speed = bat ? 28 : 40;
      const moving: Moving = {
        pose: { position },
        velocity: { x: 0, y: 0, z: -speed },
        parts: [
          {
            shape: bat
              ? {
                  kind: "capsule",
                  radius,
                  from: { x: 0, y: -0.23, z: 0 },
                  to: { x: 0, y: 0.23, z: 0 },
                }
              : { kind: "ball", radius },
          },
        ],
      };
      const before: Moving = {
        pose: { position: { x: 0, y: 0, z: 0.115 } },
        velocity: { x: 0, y: 0, z: 0 },
        parts: [{ shape: { kind: "box", half: { x: 0.14, y: 0.11, z: 0.02 } } }],
      };
      const predicted = meet(R, moving, before, 0.02)!;
      expect(
        meet(R, { ...moving, pose: { position: { ...position, x: 0.3 } } }, before, 0.02),
      ).toBeNull();
      expect(predicted.seconds).toBeCloseTo((0.42 - 0.135 - radius) / speed, 5);
      const object = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(0, 0, 0.42)
          .setLinvel(0, 0, -speed)
          .setCcdEnabled(true),
      );
      const collider = world.createCollider(
        bat
          ? R.ColliderDesc.capsule(0.23, radius).setMass(0.88)
          : R.ColliderDesc.ball(radius).setMass(0.145),
        object,
      );
      let first = Infinity;
      for (let i = 0; i < 80; i++) {
        world.step();
        expect(pushOf(world, part.core, collider)).toBe(0);
        if (pushOf(world, part.skin, collider) > 0) {
          first = (i + 1) * world.timestep;
          break;
        }
      }
      expect(Math.abs(first - predicted.seconds)).toBeLessThan(world.timestep);
      expect(object.linvel().z).toBeGreaterThan(-speed);
      expect(momentum(part)).toBeLessThan(0);
    } finally {
      world.free();
    }
  },
);
