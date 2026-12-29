import { batColorOf } from "@blipit/scene3d/renderer/characters/identity";
import { BAT_PROFILE } from "@blipit/scene3d/renderer/characters/turnedBat";
import { movesByItself } from "@blipit/scene3d/renderer/finish/moving";
import { shadowBat } from "@blipit/scene3d/renderer/scene/contactSources";
import { droppedBat } from "@blipit/scene3d/timeline/batFall";
import type { ActorRole } from "@blipit/scene3d/timeline/types";
import type { PerspectiveCamera, Scene } from "three";
import {
  Frustum,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Sphere,
  Vector2,
  Vector3,
} from "three";

import type { SavedPlayerLooks } from "../../timeline/physique";
import type { PlayScript } from "../../timeline/playScript";
import { personId } from "./rosters";

const UP = new Vector3(0, 1, 0);
/** Who lets go of a bat: the hitter, and the next one if he comes over to greet somebody. */
const DROPPERS: readonly ActorRole[] = ["batter", "on_deck"];

/** Metres a camera moves between two pictures only if they are different shots. */
const CUT = 2;

/**
 * The bats that somebody has let go of: they fall, bounce, roll to a stop and stay there. When the
 * next play begins in the same shot they still lie there, and are gone once nobody sees it.
 */
export class LooseBats {
  private readonly meshes: readonly Mesh<LatheGeometry, MeshStandardMaterial>[];
  private readonly aim = new Vector3();
  private readonly frustum = new Frustum();
  private readonly seen = new Matrix4();
  private readonly around = new Sphere(new Vector3(), 1);
  private readonly stood = new Vector3();
  private readonly left = new Set<Mesh>();
  private script: PlayScript | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly saved: SavedPlayerLooks = {},
  ) {
    const outline = BAT_PROFILE.map(([up, radius]) => new Vector2(radius, up));
    const shape = new LatheGeometry(outline, 18);
    this.meshes = DROPPERS.map(() => {
      const mesh = new Mesh(shape, movesByItself(new MeshStandardMaterial({ roughness: 0.42 })));
      mesh.castShadow = mesh.receiveShadow = true;
      shadowBat(mesh);
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    });
  }

  update(script: PlayScript, time: number, camera: PerspectiveCamera): void {
    const { before, seq } = script.event;
    if (this.script !== script) {
      const goesOn = this.script !== null && seq > this.script.event.seq;
      this.left.clear();
      if (goesOn) for (const mesh of this.meshes) if (mesh.visible) this.left.add(mesh);
      this.script = script;
    }
    const sameShot = this.stood.distanceTo(camera.position) < CUT;
    this.stood.copy(camera.position);
    this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.seen);
    DROPPERS.forEach((role, i) => {
      const mesh = this.meshes[i];
      const owner = script.actors.find((actor) => actor.role === role);
      const bat = owner ? droppedBat(owner, time) : null;
      if (!owner || !bat) {
        this.around.center.copy(mesh.position);
        if (!sameShot || !this.frustum.intersectsSphere(this.around)) this.left.delete(mesh);
        mesh.visible = this.left.has(mesh);
        return;
      }
      this.left.delete(mesh);
      mesh.visible = true;
      const own = owner.playerId ?? owner.role;
      const team = owner.team ?? 0;
      const look = this.saved[before.teams[team]]?.[own];
      mesh.material.color.set(look?.batColor ?? batColorOf(personId(before, team, own)));
      mesh.position.set(...bat.at);
      mesh.quaternion.setFromUnitVectors(UP, this.aim.set(...bat.dir));
      mesh.scale.setScalar(owner.physique.height);
    });
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
