import type { Collider, SoftBody, World } from "@dimforge/rapier3d-compat";

import type { Rapier } from "./ballFlight";
import { placed } from "./shapes";
import type { Pose } from "./things";

/** A compliant patch over a firm link. Local +z points out from the attachment
 * face. Its mass is part of the link's budget, not extra equipment. */
export interface Layer {
  base: Pose;
  halfWidth: number;
  halfHeight: number;
  thickness: number;
  mass: number;
  frequency: number;
  damping: number;
  /** The core and its own tissue must not collide with each other. */
  groups: number;
}

// Four corners at the attachment face, then the same four at the skin.
// The six tetrahedra share a diagonal from 0 to 6. Each surface triangle
// belongs to a cell and winds outwards, including when the player turns.
const CELLS = [0, 1, 2, 6, 0, 2, 3, 6, 0, 3, 7, 6, 0, 7, 4, 6, 0, 4, 5, 6, 0, 5, 1, 6];
const SURFACE = [
  0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6,
  1, 6, 5,
];
const EDGES = [
  0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7, 0, 2, 4, 6, 0, 5, 3, 6, 0,
  7, 1, 6, 0, 6,
];

/** Attach to a live dynamic core. Preserve translation and spin, even if
 * this link is already moving. The world owns the returned soft body. */
export const attachLayer = (R: Rapier, world: World, core: Collider, layer: Layer): SoftBody => {
  const body = core.parent();
  if (!body?.isDynamic()) throw new Error("A soft layer needs a dynamic core");
  const remaining = core.mass() - layer.mass;
  if (!(layer.mass > 0 && remaining > 0))
    throw new Error("A soft layer must leave mass in the core");
  const { halfWidth: w, halfHeight: h, thickness } = layer;
  if (!(w > 0 && h > 0 && thickness > 0)) throw new Error("A soft layer needs positive dimensions");
  const frame = placed({ position: body.translation(), turn: body.rotation() }, layer.base);
  const points: number[] = [];
  for (const z of [0, thickness]) {
    for (const [x, y] of [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ] as const) {
      const p = placed(frame, { position: { x, y, z } }).position;
      points.push(p.x, p.y, p.z);
    }
  }
  const surface = R.ColliderDesc.ball(0.001)
    .setCollisionGroups(layer.groups)
    .setFriction(core.friction())
    .setRestitution(core.restitution());
  const desc = new R.SoftBodyDesc(points)
    .setEdges(EDGES)
    .setCells(CELLS)
    .setSurface(SURFACE)
    .setSoftness(layer.frequency, layer.damping)
    .setParticleRadius(0.001)
    .setSurfaceCollider(surface)
    .setMass(layer.mass);
  const tissue = world.createSoftBody(desc);
  for (let i = 0; i < 8; i++) {
    tissue.setParticleVelocity(i, body.velocityAtPoint(tissue.particlePosition(i)));
    if (i < 4) tissue.attachParticle(i, body);
  }
  core.setMass(remaining);
  return tissue;
};
