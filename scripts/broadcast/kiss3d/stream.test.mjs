import assert from "node:assert/strict";
import test from "node:test";
import {
  Bone,
  BoxGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Mesh,
  InstancedBufferGeometry,
  InstancedBufferAttribute,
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
  assert.equal(proof.triangles, 36);
  assert.equal(commands[10], 2);
  assert.equal(items[12], 1);
  assert.equal(items[2 * 32 + 12], -1);
  assert.equal(bones[12], 0);
  assert.equal(bones[13], 0.25);
  assert.equal(view.length, 84);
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

test("the shadow camera and strike overlay use only the current TV inputs", () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera(27, 16 / 9, 0.05, 200);
  camera.position.z = 6;
  const sun = new DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.position.set(2, 5, 1);
  const ball = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  ball.castShadow = true;
  scene.add(sun, sun.target, ball);
  const pack = stream(
    { mesh() {}, update() {} },
    {
      properties: { get: () => ({}) },
      shadowMap: { enabled: true },
      domElement: { width: 1280, height: 720 },
    },
  );
  const pitch = {
    release: 1,
    cross: 2,
    zone: { left: -0.2, right: 0.2, z: 0, top: 1.2, bottom: 0.6 },
    at: (t) => [0.1, t * 0.5, t - 2],
  };
  const first = pack(scene, camera, { pitch, opacity: 1, verdict: null, head: null });
  assert.equal(first.proof.shadowMap, 2048);
  assert.equal(first.args[1][30], 1);
  assert.equal(first.args[3].at(-4), 24);
  sun.position.x = 5;
  const next = pack(scene, camera, { pitch, opacity: 1, verdict: "strike", head: 2 });
  assert.notDeepEqual(next.args[0].slice(56, 72), first.args[0].slice(56, 72));
  assert.equal(next.args[3].at(-4), (4 + 39 + 32) * 6);
  const cleared = pack(scene, camera, null);
  assert.equal(cleared.proof.zone, false);
  assert.equal(cleared.proof.draws, 1);
});
test("visibility changes move seat instances without re-uploading chair geometry", () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera(27, 16 / 9, 0.05, 200);
  camera.position.z = 6;
  const g = new InstancedBufferGeometry();
  const box = new BoxGeometry();
  g.setAttribute("position", box.attributes.position);
  g.setIndex(box.index);
  const place = new InstancedBufferAttribute(new Float32Array([1, 2, 3, 0, 4, 5, 6, 0]), 4);
  g.setAttribute("place", place);
  g.instanceCount = 2;
  scene.add(new Mesh(g, new MeshStandardMaterial()));
  const uploaded = [];
  const pack = stream(
    { mesh: (id) => uploaded.push(id), update: assert.fail },
    { properties: { get: () => ({}) } },
  );
  const first = pack(scene, camera);
  assert.equal(first.proof.seats, 2);
  assert.equal(first.args[1][44], 4);
  place.setX(0, 7);
  place.needsUpdate = true;
  g.instanceCount = 1;
  const second = pack(scene, camera);
  assert.equal(second.proof.seats, 1);
  assert.equal(second.args[1][12], 7);
  assert.equal(uploaded.length, 1);
});
