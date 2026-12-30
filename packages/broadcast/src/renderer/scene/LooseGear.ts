import { slump } from "@blipit/scene3d/renderer/characters/crown";
import type { CharacterLibrary, TeamLook } from "@blipit/scene3d/renderer/types";
import { looseGear, workOnFall } from "@blipit/scene3d/timeline/headgear";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { Scene } from "three";

import type { PlayScript } from "../../timeline/playScript";

type GearMesh = ReturnType<NonNullable<CharacterLibrary["looseGear"]>>;

/** Milliseconds of each picture for working out a fall that is still to come: more as it comes near. */
const sliceFor = (secondsLeft: number): number => (secondsLeft > 4 ? 3 : secondsLeft > 2 ? 6 : 12);

/** Masks, helmets and caps that are off: in somebody's hand, in the air, and where they came to rest. */
export class LooseGear {
  /** For each team as many of a kind as are loose at once, made when they are first needed. */
  private readonly meshes = new Map<string, GearMesh>();

  constructor(
    private readonly scene: Scene,
    private readonly library: Pick<CharacterLibrary, "looseGear">,
    private readonly looks: readonly [TeamLook, TeamLook],
  ) {}

  private of({ team, equipment: { head, earFlap } }: ActorTrack, used: Set<string>): GearMesh {
    if (team === null) return null;
    let key = [team, head, earFlap].join(":");
    while (used.has(key)) key += "'";
    used.add(key);
    const known = this.meshes.get(key);
    if (known !== undefined) return known;
    const mesh = this.library.looseGear?.(this.looks[team], { head, earFlap }) ?? null;
    this.meshes.set(key, mesh);
    if (mesh) {
      mesh.visible = false;
      this.scene.add(mesh);
    }
    return mesh;
  }

  update({ actors }: PlayScript, time: number): void {
    for (const mesh of this.meshes.values()) if (mesh) mesh.visible = false;
    const used = new Set<string>();
    for (const track of actors) {
      if (!track.headgear) continue;
      // A little of it in every picture, long before it comes off.
      workOnFall(track, sliceFor((track.headgear.thrown?.t ?? 0) - time));
      // Made as the play begins, not at the moment it comes off.
      const mesh = this.of(track, used);
      const loose = mesh && looseGear(track, time);
      if (!loose) continue;
      mesh.visible = true;
      mesh.position.fromArray(loose.at);
      mesh.quaternion.fromArray(loose.turn);
      mesh.scale.setScalar(loose.scale);
      slump(mesh.geometry, loose.crown);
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
