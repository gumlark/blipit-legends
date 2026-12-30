/** Ours has to move everything but balls as the published package does, bit for bit, and balls better. */
import ours from "@dimforge/rapier3d-compat";
import published from "@dimforge/rapier3d-deterministic-compat";
import assert from "node:assert/strict";
import { log } from "node:console";

await published.init();
await ours.init();

const RADIUS = 0.0368;
/** 30 things fall in a heap. */
const heap = (R, { round = false, fast = false } = {}) => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 50;
  world.createCollider(R.ColliderDesc.cuboid(300, 1, 300).setTranslation(0, -1, 0));
  const bodies = Array.from({ length: 30 }, (_, i) => {
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCcdEnabled(i % 2 === 0)
        .setTranslation((i % 5) * 0.06, 0.5 + i * 0.07, (i % 3) * 0.05)
        .setLinvel(i % 7, 3, -(i % 4))
        .setAngvel({ x: 260, y: i, z: 0 }),
    );
    if (fast) body.setAllowFastRotation(true);
    const { ball, capsule, cuboid } = R.ColliderDesc;
    const shape = round
      ? ball(RADIUS)
      : i % 3
        ? capsule(RADIUS, RADIUS / 2)
        : cuboid(RADIUS, RADIUS, 0.02);
    world.createCollider(shape.setMass(0.145).setRestitution(0.5), body);
    return body;
  });
  const start = bodies[0].angvel().x;
  world.step();
  const spin = bodies[0].angvel().x / start;
  for (let i = 1; i < 500; i++) world.step();
  const numbers = bodies.flatMap((body) =>
    [body.translation(), body.linvel(), body.angvel()].flatMap(({ x, y, z }) => [x, y, z]),
  );
  return { numbers, spin };
};

assert.deepEqual(heap(ours).numbers, heap(published).numbers, "The two builds differ");
const [held, free] = [heap(ours, { round: true }), heap(ours, { round: true, fast: true })];
assert(free.spin > 0.99 && held.spin < 0.2, "The switch doesn't work");

/** How a ball does that rolls for a second, with nothing to slow it down. */
const roll = (R, speed) => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 200;
  world.createCollider(R.ColliderDesc.cuboid(300, 1, 300).setTranslation(0, -1, 0));
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(0, RADIUS, 0)
      .setLinvel(speed, 0, 0)
      .setAngvel({ x: 0, y: 0, z: -speed / RADIUS }),
  );
  body.setAllowFastRotation?.(true);
  world.createCollider(R.ColliderDesc.ball(RADIUS).setMass(0.145), body);
  let deepest = 0;
  for (let i = 0; i < 200; i++) {
    world.step();
    deepest = Math.max(deepest, RADIUS - body.translation().y);
  }
  return { deepest, kept: body.linvel().x / speed };
};
const { deepest, kept } = roll(ours, 38);
assert(deepest < 0.0005 && kept > 0.998, "A rolling ball sinks");
log(
  `Same ${heap(ours).numbers.length} numbers after 500 steps. Spin left after one step: ${held.spin.toFixed(2)}, with the switch ${free.spin.toFixed(2)}. A rolling ball sinks ${(deepest * 1000).toFixed(1)} mm and keeps ${(kept * 100).toFixed(1)}% of its speed.`,
);
