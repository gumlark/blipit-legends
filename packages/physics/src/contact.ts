import type { Collider, World } from "@dimforge/rapier3d-compat";

/** Normal impulse in the last step from the pair's contact manifolds, in N s.
 * Two deformable surfaces have none. Zero here cannot rule out a push.
 * See Rapier 0.36, src/geometry/contact_pair.rs, ContactPair.rigid. */
export const pushOf = (world: World, one: Collider, other: Collider): number => {
  let sum = 0;
  world.contactPair(one, other, (contact) => {
    for (let i = 0; i < contact.numContacts(); i++) sum += contact.contactImpulse(i);
  });
  return sum;
};
