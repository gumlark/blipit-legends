/** The published package's types, and the one method that our build adds. */
import type { RigidBody } from "@dimforge/rapier3d-deterministic-compat";
import published from "@dimforge/rapier3d-deterministic-compat";

declare module "../rapier3d-deterministic-compat/dist/dynamics/rigid_body" {
  interface RigidBody {
    /**
     * Lets this body turn by more than an eighth of a turn in one step. For round things only:
     * Rapier's sweep for fast bodies counts on small turns.
     */
    setAllowFastRotation(on: boolean): void;
  }
}

export * from "@dimforge/rapier3d-deterministic-compat";
export default published;
export type { RigidBody };
