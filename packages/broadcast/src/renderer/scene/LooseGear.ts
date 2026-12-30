import type { CharacterLibrary, TeamLook } from "@blipit/scene3d/renderer/types";
import { looseGear } from "@blipit/scene3d/timeline/headgear";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { Scene } from "three";

import type { PlayScript } from "../../timeline/playScript";

type GearMesh = ReturnType<NonNullable<CharacterLibrary["looseGear"]>>;

/** Masks, helmets and caps that are off: in somebody's hand, in the air, and where they came to rest. */
export class LooseGear {
  /** One of each kind for each team, made when it is first needed. */
  private readonly meshes = new Map<string, GearMesh>();

  constructor(
    private readonly scene: Scene,
    private readonly library: Pick<CharacterLibrary, "looseGear">,
    private readonly looks: readonly [TeamLook, TeamLook],
  ) {}

  private of({ team, equipment: { head, earFlap } }: ActorTrack): GearMesh {
    if (team === null) return null;
    const key = [team, head, earFlap].join(":");
    const known = this.meshes.get(key);
    if (known !== undefined) return known;
    const mesh = this.library.looseGear?.(this.looks[team], { head, earFlap }) ?? null;
    this.meshes.set(key, mesh);
    if (mesh) this.scene.add(mesh);
    return mesh;
  }

  update({ actors }: PlayScript, time: number): void {
    for (const mesh of this.meshes.values()) if (mesh) mesh.visible = false;
    for (const track of actors) {
      if (!track.headgear) continue;
      // Made as the play begins, not at the moment it comes off.
      const mesh = this.of(track);
      const loose = mesh && looseGear(track, time);
      if (!loose) continue;
      // Somebody else in the same kind may have his on.
      mesh.visible = true;
      mesh.position.fromArray(loose.at);
      mesh.quaternion.fromArray(loose.turn);
      mesh.scale.setScalar(loose.scale);
      if (mesh.morphTargetInfluences?.length) mesh.morphTargetInfluences[0] = loose.give;
    }
  }

  dispose(): void {
    for (const mesh of this.meshes.values()) {
      if (!mesh) continue;
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.meshes.clear();
  }
}
