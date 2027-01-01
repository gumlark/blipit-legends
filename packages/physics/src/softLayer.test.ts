import type { Collider, RigidBody, World } from "@dimforge/rapier3d-compat";
import { expect, it, vi } from "vitest";

import type { Rapier } from "./ballFlight";
import { attachLayer, type Layer } from "./softLayer";

const layer: Layer = {
  base: { position: { x: 0, y: 0, z: 0.12 } },
  halfWidth: 0.15,
  halfHeight: 0.1,
  thickness: 0.025,
  mass: 2,
  frequency: 32,
  damping: 1,
  groups: 0x40001,
};

it.each([
  { change: {}, dynamic: false, reason: "dynamic core" },
  { change: { mass: 0 }, dynamic: true, reason: "mass" },
  { change: { mass: 20 }, dynamic: true, reason: "mass" },
  { change: { thickness: -0.01 }, dynamic: true, reason: "dimensions" },
  { change: { halfWidth: 0 }, dynamic: true, reason: "dimensions" },
  { change: { halfHeight: 0 }, dynamic: true, reason: "dimensions" },
])(
  "rejects an invalid layer before allocating particles ($change, dynamic $dynamic)",
  ({ change, dynamic, reason }) => {
    const link: Pick<RigidBody, "isDynamic"> = { isDynamic: () => dynamic };
    const core: Pick<Collider, "parent" | "mass" | "setMass"> = {
      parent: () => link as RigidBody,
      mass: () => 20,
      setMass: vi.fn<Collider["setMass"]>(),
    };
    const world: Pick<World, "createSoftBody"> = {
      createSoftBody: vi.fn<World["createSoftBody"]>(),
    };
    const physics: Partial<Rapier> = {};
    expect(() =>
      attachLayer(physics as Rapier, world as World, core as Collider, { ...layer, ...change }),
    ).toThrow(reason);
    expect(world.createSoftBody).not.toHaveBeenCalled();
    expect(core.setMass).not.toHaveBeenCalled();
  },
);
