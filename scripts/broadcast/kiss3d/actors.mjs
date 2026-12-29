import {
  Group,
  Vector3,
  BufferAttribute,
  Bone,
  BufferGeometry,
  Color,
  Matrix4,
  MeshStandardMaterial,
  Scene,
  Skeleton,
  SkinnedMesh,
} from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { teamLooks } from "../../../packages/broadcast/src/renderer/scene/teamLooks";
import people from "../../../packages/scene3d/src/renderer/characters/people.json";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { REST_SKELETON, solvePose } from "@blipit/scene3d/motion";
import { bottomHand } from "@blipit/scene3d/timeline/sampling";

export async function binary(scene) {
  // With flat joints no single weighted joint is an ancestor of all others.
  const exporter = new GLTFExporter().register((writer) => ({
    afterParse() {
      for (const skin of writer.json.skins ?? []) delete skin.skeleton;
    },
  }));
  const bytes = await exporter.parseAsync(scene, { binary: true, trs: true });
  if (!(bytes instanceof ArrayBuffer)) throw Error("GLB required");
  return new Uint8Array(bytes);
}

// The Kiss3d glTF importer reads base color, but ignores COLOR_0. Group triangles by
// kit dye, face shade and roughness. Keep position, normal and all four influences.
function uniform(source, skeleton) {
  const { sheet, trim, color, decal } = source.attributes;
  const groups = new Map();
  for (let i = 0; i < source.index.count; i += 3) {
    const v = source.index.getX(i);
    const dye = new Color().fromBufferAttribute(color, v);
    if (!decal && sheet.getX(v) === 0) {
      const shade = Math.round(dye.r * 8) / 8;
      dye.setRGB(...people[0].tone).multiplyScalar(shade);
    }
    const roughness = !decal
      ? 0.68
      : sheet.getX(v) === 3 && Math.abs(trim.getW(v) - 0.3) < 0.001
        ? 0.3
        : 0.9;
    const key = dye.getHexString() + "/" + roughness;
    if (!groups.has(key))
      groups.set(key, {
        material: new MeshStandardMaterial({ color: dye, roughness }),
        indices: [],
      });
    groups.get(key).indices.push(v, source.index.getX(i + 1), source.index.getX(i + 2));
  }
  const group = new Group();
  // Kiss3d allocates a separate vertex buffer for each primitive. Remap before
  // exporting so a small trim group doesn't duplicate the whole body in Wasm.
  for (const { material, indices } of groups.values()) {
    const g = new BufferGeometry();
    const remap = new Map();
    g.setIndex(
      indices.map((v) => {
        if (!remap.has(v)) remap.set(v, remap.size);
        return remap.get(v);
      }),
    );
    for (const key of ["position", "normal", "skinIndex", "skinWeight"]) {
      const { itemSize, array } = source.getAttribute(key);
      const compact = new array.constructor(remap.size * itemSize);
      for (const [v, index] of remap)
        for (let j = 0; j < itemSize; j++) compact[index * itemSize + j] = array[v * itemSize + j];
      g.setAttribute(key, new BufferAttribute(compact, itemSize));
    }
    const mesh = new SkinnedMesh(g, material);
    mesh.bind(skeleton, new Matrix4());
    group.add(mesh);
  }
  return group;
}

export function actors(fixture, library, scene) {
  const looks = teamLooks(fixture.catch.script.event.before);
  const glb = new Scene();
  const subject = new Vector3();
  const players = fixture.actors.map((track) => {
    const player = library.create({
      ...track.equipment,
      kind: "player",
      id: track.playerId ?? track.role,
      passing: true,
      look: looks[track.team],
      throws: track.throws,
      jerseyName: "",
      jerseyNumber: "0",
      catcherGear: false,
      physique: track.physique,
    });
    scene.add(player.object);
    player.setDistance(7); // Pin the same middle mesh as the 3534e1cbc comparison.
    const meshes = player.object.children.filter((m) => m.isSkinnedMesh && m.visible);
    const { bones, boneInverses } = meshes[0].skeleton;
    // One common parent, then flat world-space joints in source order. The synthetic
    // parent has no weights. Kiss3d multiplies jointWorld by the original inverse bind.
    const root = new Bone();
    const joints = bones.map((b) => {
      const joint = new Bone();
      joint.name = b.name;
      root.add(joint);
      return joint;
    });
    const skeleton = new Skeleton(joints, boneInverses);
    glb.add(root);
    const levels = [7, 1, 50].map((distance) => {
      player.setDistance(distance);
      const pair = player.object.children.filter((m) => m.isSkinnedMesh && m.visible);
      if (pair.length !== 2) throw Error("Expected kit and skin");
      const group = new Group();
      for (const m of pair) group.add(uniform(m.geometry, skeleton));
      glb.add(group);
      return pair;
    });
    player.setDistance(7);
    return { track, player, bones, levels };
  });
  return {
    glb,
    players,
    apply(poses, camera, original) {
      players.forEach(({ player, track }, i) => {
        const o = player.object;
        o.visible = !!poses[i];
        if (!o.visible) return;
        const { root, pose, scale, onBall, hasBat } = poses[i];
        o.position.set(root.at[0], groundHeight(...root.at), root.at[1]);
        o.rotation.y = root.yaw;
        o.scale.setScalar(scale);
        subject.copy(o.position);
        subject.y += 1;
        const zoom = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((25 * Math.PI) / 180);
        player.setDistance(original ? 7 : camera.position.distanceTo(subject) * zoom);
        player.applyPose(solvePose(pose, REST_SKELETON));
        if (track.role === "batter") player.setBat(hasBat ? pose.batDir : null, bottomHand(track));
        player.setBall?.(track.throws === "R" ? "r" : "l", onBall);
      });
    },
    describe() {
      return players.flatMap(({ player, track, bones, levels }) =>
        player.object.visible
          ? [
              {
                role: track.role,
                world: player.object.matrixWorld.toArray(),
                vertices: levels.find((pair) => pair[0].visible)[0].geometry.attributes.position
                  .count,
                bones: bones.length,
                joints: bones
                  .filter((b) => /^(hand|foot)_[lr]$/.test(b.name))
                  .map((b) => ({ name: b.name, world: b.matrixWorld.toArray() })),
                allJoints: Object.fromEntries(bones.map((b) => [b.name, b.matrixWorld.toArray()])),
              },
            ]
          : [],
      );
    },
  };
}
