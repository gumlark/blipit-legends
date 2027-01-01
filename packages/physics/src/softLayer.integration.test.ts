import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";

import { attachLayer } from "./index";

beforeAll(() => R.init());

it("starts moving tissue with the rotation and velocity of its own bone", () => {
  const world = new R.World({ x: 0, y: 0, z: 0 });
  try {
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(2, 3, 4)
        .setLinvel(2, 0, -1)
        .setAngvel({ x: 0, y: 3, z: 0 }),
    );
    const core = world.createCollider(
      R.ColliderDesc.cuboid(0.15, 0.12, 0.095).setMass(20).setCollisionGroups(0x20001),
      body,
    );
    const pad = attachLayer(R, world, core, {
      base: { position: { x: 0, y: 0, z: 0.095 } },
      halfWidth: 0.14,
      halfHeight: 0.11,
      thickness: 0.04,
      mass: 2,
      frequency: 32,
      damping: 1,
      groups: 0x40001,
    });
    const p = pad.particlePosition(6);
    expect(p.x).toBeCloseTo(2.14, 5);
    expect(p.y).toBeCloseTo(3.11, 5);
    expect(p.z).toBeCloseTo(4.135, 5);
    const v = pad.particleVelocity(6);
    expect(v.x).toBeCloseTo(2 + 3 * 0.135, 5);
    expect(v.z).toBeCloseTo(-1 - 3 * 0.14, 5);
    world.step();
    expect(body.mass()).toBeCloseTo(18, 4);
  } finally {
    world.free();
  }
});

/** A rib support with its front face toward the dirt. SI units. */
function drop(kg: number, floor: boolean) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  try {
    world.timestep = 1 / 240;
    world.numSolverIterations = 12;
    if (floor) world.createCollider(R.ColliderDesc.cuboid(1, 0.5, 1).setTranslation(0, -0.5, 0));
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(0, 0.21, 0)
        .setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }),
    );
    const core = world.createCollider(
      R.ColliderDesc.cuboid(0.15, 0.12, 0.095).setMass(kg).setCollisionGroups(0x20001),
      body,
    );
    const pad = attachLayer(R, world, core, {
      base: { position: { x: 0, y: 0, z: 0.095 } },
      halfWidth: 0.14,
      halfHeight: 0.11,
      thickness: 0.04,
      mass: kg * 0.12,
      frequency: 32,
      damping: 1,
      groups: 0x40001,
    });
    expect(pad.rootBody().isSoftFrame()).toBe(true);
    expect(pad.numParticles()).toBe(8);
    let mass = core.mass();
    for (let i = 0; i < 8; i++) mass += pad.particleMass(i);
    expect(mass).toBeCloseTo(kg, 4);
    const samples = [];
    for (let i = 0; i < 96; i++) {
      world.step();
      const p = pad.particlePositions();
      const at = body.translation();
      const inner = (p[1] + p[4] + p[7] + p[10]) / 4;
      const outer = (p[13] + p[16] + p[19] + p[22]) / 4;
      samples.push({ y: at.y, gap: at.y - inner, depth: inner - outer, skin: outer });
    }
    return samples;
  } finally {
    world.free();
  }
}

it.each([15, 20, 25])("a %i kg link falls freely with the soft frame still attached", (kg) => {
  const frames = drop(kg, false);
  const last = frames.at(-1)!;
  expect(last.y).toBeCloseTo(0.21 - 0.5 * 9.81 * 0.4 ** 2, 2);
  for (const f of frames) {
    expect(f.gap).toBeCloseTo(0.095, 3);
    expect(f.depth).toBeCloseTo(0.04, 3);
  }
});

it("the ground can compress the skin and arrest the core without a scripted lift", () => {
  const frames = drop(20, true);
  expect(frames).toEqual(drop(20, true));
  const hit = frames.slice(30);
  expect(Math.min(...hit.map((f) => f.y))).toBeGreaterThan(0.094);
  expect(Math.min(...hit.map((f) => f.skin))).toBeGreaterThan(-0.003);
  expect(Math.min(...hit.map((f) => f.depth))).toBeLessThan(0.039);
  expect(Math.min(...hit.map((f) => f.depth))).toBeGreaterThan(0);
  expect(hit.at(-1)!.depth).toBeGreaterThan(Math.min(...hit.map((f) => f.depth)));
  expect(Math.max(...hit.map((f) => Math.abs(f.gap - 0.095)))).toBeLessThan(0.003);
});
