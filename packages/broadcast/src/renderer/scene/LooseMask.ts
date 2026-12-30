import type { CharacterLibrary, TeamLook } from "@blipit/scene3d/renderer/types";
import { looseMask } from "@blipit/scene3d/timeline/headgear";
import type { Scene } from "three";

import type { PlayScript } from "../../timeline/playScript";

type MaskMesh = ReturnType<NonNullable<CharacterLibrary["looseMask"]>>;

/** The mask a catcher has thrown off: in his hand, in the air, and where it came to rest. */
export class LooseMask {
  /** One for each team, made when it is first needed. */
  private readonly masks = new Map<0 | 1, MaskMesh>();

  constructor(
    private readonly scene: Scene,
    private readonly library: Pick<CharacterLibrary, "looseMask">,
    private readonly looks: readonly [TeamLook, TeamLook],
  ) {}

  private of(team: 0 | 1): MaskMesh {
    const known = this.masks.get(team);
    if (known !== undefined) return known;
    const mesh = this.library.looseMask?.(this.looks[team]) ?? null;
    this.masks.set(team, mesh);
    if (mesh) {
      mesh.visible = false;
      this.scene.add(mesh);
    }
    return mesh;
  }

  update(script: PlayScript, time: number): void {
    const wearer = script.actors.find(({ headgear }) => headgear);
    // Made as the play begins, not at the moment it comes off.
    const mask = wearer && wearer.team !== null ? this.of(wearer.team) : null;
    for (const mesh of this.masks.values()) if (mesh) mesh.visible = false;
    const loose = mask && looseMask(wearer!, time);
    if (!mask || !loose) return;
    mask.visible = true;
    mask.position.fromArray(loose.at);
    mask.quaternion.fromArray(loose.turn);
    mask.scale.setScalar(loose.scale);
  }

  dispose(): void {
    for (const mesh of this.masks.values()) {
      if (!mesh) continue;
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.masks.clear();
  }
}
