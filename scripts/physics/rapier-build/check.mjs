/** With the switch off, our build has to give the same bytes as the published package. */
import published from "@dimforge/rapier3d-deterministic-compat";
import assert from "node:assert/strict";
import { log } from "node:console";

const ours = await import(new URL("../../../.cache/rapier-build/out/rapier.mjs", import.meta.url));
await published.init();
await ours.init();

const after = (R, steps, fast) => {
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
    world.createCollider(R.ColliderDesc.ball(0.0368).setMass(0.145).setRestitution(0.5), body);
    return body;
  });
  const start = bodies[0].angvel().x;
  world.step();
  const spin = bodies[0].angvel().x / start;
  for (let i = 1; i < steps; i++) world.step();
  return { bytes: Buffer.from(world.takeSnapshot()), spin };
};

const [a, b] = [after(published, 500), after(ours, 500)];
assert(a.bytes.equals(b.bytes), "The two builds differ with the switch off");
const free = after(ours, 500, true);
assert(free.spin > 0.99 && b.spin < 0.2, "The switch doesn't work");
log(
  `Same ${a.bytes.length} bytes after 500 steps. Spin left after one step: ${b.spin.toFixed(2)}, with the switch ${free.spin.toFixed(2)}.`,
);
