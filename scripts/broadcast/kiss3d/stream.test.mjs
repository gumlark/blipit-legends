import assert from "node:assert/strict";
import test from "node:test";
import {
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
} from "three";
import { stream } from "./stream.mjs";

test("the live packet follows a posed actor, a moving camera, instances and dirty geometry", () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera(27, 16 / 9, 0.05, 200);
  camera.position.z = 5;
  const material = new MeshStandardMaterial();
  const g = new BoxGeometry();
  const count = g.attributes.position.count;
  g.setAttribute("skinIndex", new Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  const weights = new Float32Array(count * 4);
  for (let j = 0; j < count; j++) weights[4 * j] = 1;
  g.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
  const player = new SkinnedMesh(g, material);
  const bone = new Bone();
  player.add(bone);
  player.bind(new Skeleton([bone]), new Matrix4());
  player.position.x = 1;
  bone.position.y = 0.25;
  const seats = new InstancedMesh(new BoxGeometry(), material, 2);
  seats.setMatrixAt(1, new Matrix4().makeTranslation(-1, 0, 0));
  scene.add(player, seats);
  const meshes = [],
    updates = [];
  const pack = stream(
    { mesh: (...args) => meshes.push(args), update: (id) => updates.push(id) },
    { properties: { get: () => ({}) } },
  );
  const {
    args: [view, items, bones, commands],
    proof,
  } = pack(scene, camera);
  assert.equal(proof.actors, 1);
  assert.equal(proof.draws, 2);
  assert.equal(commands[10], 2);
  assert.equal(items[12], 1);
  assert.equal(items[2 * 32 + 12], -1);
  assert.equal(bones[12], 0);
  assert.equal(bones[13], 0.25);
  assert.equal(view.length, 56);
  assert.equal(meshes.length, 2);
  camera.position.z = 6;
  bone.position.y = 0.75;
  g.attributes.position.needsUpdate = true;
  const next = pack(scene, camera);
  assert.notDeepEqual(next.proof.projection, proof.projection);
  assert.equal(next.args[2][13], 0.75);
  assert.equal(meshes.length, 2);
  assert.deepEqual(updates, [meshes[0][0]]);
});
