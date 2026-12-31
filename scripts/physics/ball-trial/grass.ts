/** One hop on a soft patch of grass, against the speed that Penn State measured.
 * yarn tsx scripts/physics/ball-trial/grass.ts */
import { log, table } from "node:console";

import { loadRapier } from "./hits";
import { BASEBALL } from "./things";

interface Patch {
  /** Half lengths in metres. */
  half: { x: number; y: number; z: number };
  points: readonly [number, number, number];
}
const LARGE: Patch = { half: { x: 0.35, y: 0.025, z: 0.15 }, points: [15, 3, 7] };
/** Just the grass under one hop. */
const SMALL: Patch = { half: { x: 0.15, y: 0.025, z: 0.075 }, points: [7, 2, 4] };

const main = async () => {
  const R = await loadRapier();

  const hop = (
    speed: number,
    degrees: number,
    hz: number,
    soft: { frequency: number; damping: number; mass: number; grip: number; patch: Patch } | null,
  ) => {
    const world = new R.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / hz;
    const top = soft ? 2 * soft.patch.half.y : 0;
    if (soft) {
      const { half, points } = soft.patch;
      const patch = world.createSoftBody(
        R.SoftBodyDesc.cuboid({ x: 0, y: half.y, z: 0 }, half, ...points)
          .setSoftness(soft.frequency, soft.damping)
          .setMass(soft.mass)
          .setSurfaceCollider(R.ColliderDesc.ball(1).setFriction(soft.grip).setRestitution(0)),
      );
      for (let i = 0; i < patch.numParticles(); i++)
        if (patch.particlePosition(i).y < 0.001) patch.setParticlePinned(i, true);
    } else {
      world.createCollider(
        R.ColliderDesc.cuboid(10, 1, 10)
          .setTranslation(0, -1, 0)
          .setRestitution(0.4)
          .setFriction(0.4),
      );
    }
    const angle = (degrees * Math.PI) / 180;
    const v = { x: speed * Math.cos(angle), y: -speed * Math.sin(angle) };
    // Two steps before it touches.
    const early = 2 / hz + 0.001;
    const ball = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCcdEnabled(true)
        .setTranslation(-v.x * early, top + BASEBALL.radius - v.y * early, 0)
        .setLinvel(v.x, v.y, 0),
    );
    ball.setAllowFastRotation(true);
    world.createCollider(
      R.ColliderDesc.ball(BASEBALL.radius)
        .setMass(BASEBALL.mass)
        .setRestitution(0.4)
        .setFriction(0.4),
      ball,
    );
    const start = performance.now();
    let low = 9;
    let steps = 0;
    for (; steps < hz * 0.05; steps++) {
      world.step();
      low = Math.min(low, ball.translation().y - BASEBALL.radius - top);
    }
    const ms = performance.now() - start;
    const out = ball.linvel();
    const spin = -ball.angvel().z * BASEBALL.radius;
    world.free();
    return {
      pace: Math.hypot(out.x, out.y) / speed,
      up: out.y / -v.y,
      forward: out.x / v.x,
      rolls: spin / out.x,
      depth: -low * 1000,
      ms,
    };
  };
  const round = (row: Record<string, number>) =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value.toFixed(3))]));

  log("Measured: pace 0.378 on grass, mean of 25 and 35 degrees at 31 and 40 m/s\n");
  const rows: Record<string, unknown>[] = [];
  for (const hz of [50, 400]) rows.push({ kind: "hard", hz, ...round(hop(31, 30, hz, null)) });
  for (const [kind, patch] of Object.entries({ large: LARGE, small: SMALL }))
    for (const hz of [400, 1000, 4000])
      for (const [frequency, damping, mass] of [
        [30, 0.5, 10],
        [100, 2, 10],
        [300, 2, 1],
      ] as const) {
        const found = hop(31, 30, hz, { frequency, damping, mass, grip: 0.6, patch });
        rows.push({ kind, hz, frequency, damping, mass, ...round(found) });
      }
  table(rows);
};

void main();
