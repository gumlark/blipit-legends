import type { Collider, World } from "@dimforge/rapier3d-compat";

/** How hard two things pushed each other in the last step. */
export const pushOf = (world: World, one: Collider, other: Collider): number => {
  let sum = 0;
  world.contactPair(one, other, (contact) => {
    for (let i = 0; i < contact.numContacts(); i++) sum += contact.contactImpulse(i);
  });
  return sum;
};
