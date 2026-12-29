import assert from "node:assert/strict";
import test from "node:test";
import {
  Bone,
  BoxGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Mesh,
  NoBlending,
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
  Vector3,
} from "three";
import { stream } from "./stream.mjs";

const screen = { domElement: { width: 1280, height: 720 } };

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
  // Players carry their rest pose for seams and stripes, unlike the packed crowd.
  g.setAttribute("rest", new Float32BufferAttribute(new Float32Array(count * 4), 4));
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
    { ...screen, properties: { get: () => ({}) } },
  );
  const {
    args: [view, items, bones, commands],
    proof,
  } = pack(scene, camera);
  assert.equal(proof.actors, 1);
  assert.equal(proof.draws, 2);
  assert.equal(proof.triangles, 36);
  assert.equal(commands[11], 2);
  assert.equal(items[12], 1);
  assert.equal(items[2 * 32 + 12], -1);
  assert.equal(bones[12], 0);
  assert.equal(bones[13], 0.25);
  assert.equal(view.length, 108);
  // One pixel as a share of the picture, for its darker corners.
  assert.deepEqual([view[27], view[31]], [Math.fround(1 / 1280), Math.fround(1 / 720)]);
  assert.equal(meshes.length, 2);
  assert.deepEqual([...meshes[0][1].slice(0, 3)], [0.5, 0.5, 0.5]);
  camera.position.z = 6;
  bone.position.y = 0.75;
  g.attributes.position.needsUpdate = true;
  const next = pack(scene, camera);
  assert.notDeepEqual(next.proof.projection, proof.projection);
  assert.equal(next.args[2][13], 0.75);
  assert.equal(meshes.length, 2);
  assert.deepEqual(updates, [meshes[0][0]]);
});

test("a moving player marked for the finish is still drawn solid", () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera(27, 16 / 9, 0.05, 200);
  camera.position.z = 5;
  const marked = new MeshStandardMaterial({ opacity: 0, blending: NoBlending });
  const hidden = new MeshStandardMaterial({ opacity: 0, transparent: true });
  scene.add(new Mesh(new BoxGeometry(), marked), new Mesh(new BoxGeometry(), hidden));
  const pack = stream({ mesh() {}, update() {} }, { ...screen, properties: { get: () => ({}) } });
  const { args, proof } = pack(scene, camera);
  assert.equal(proof.draws, 1);
  assert.equal(args[1][19], 1);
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
      ...screen,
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
  assert.equal(first.args[3].at(-5), 24);
  sun.position.x = 5;
  const next = pack(scene, camera, { pitch, opacity: 1, verdict: "strike", head: 2 });
  assert.notDeepEqual(next.args[0].slice(56, 72), first.args[0].slice(56, 72));
  assert.equal(next.args[3].at(-5), (4 + 39 + 32) * 6);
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
    { ...screen, properties: { get: () => ({}) } },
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

test("walls, seats and the ball say how the shader should colour them", () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera(27, 16 / 9, 0.05, 200);
  camera.position.z = 5;
  const add = (uniforms, geometry = new BoxGeometry()) => {
    const material = new MeshStandardMaterial();
    material.onBeforeCompile = (shader) => Object.assign(shader.uniforms, uniforms);
    scene.add(new Mesh(geometry, material));
  };
  add({ wear: { value: 0.5 } });
  add({ lit: { value: 0.25 } });
  const ball = new BoxGeometry();
  const count = ball.attributes.position.count;
  ball.setAttribute("seam", new Float32BufferAttribute(new Float32Array(count * 2).fill(2), 2));
  ball.setAttribute("way", new Float32BufferAttribute(new Float32Array(count * 3).fill(3), 3));
  add({ smear: { value: new Vector3(0.1, 0.2, 0.3) } }, ball);
  const meshes = [];
  const pack = stream(
    { mesh: (...args) => meshes.push(args), update() {} },
    { ...screen, properties: { get: () => ({}) } },
  );
  const items = pack(scene, camera).args[1];
  const flags = (i) => [...items.slice(32 * i + 20, 32 * i + 24)];
  assert.deepEqual(flags(0), [0, 10, 0, 0.5]);
  assert.deepEqual(flags(1), [0, 12, 0, 0.25]);
  assert.deepEqual(flags(2), [0, 16, 0, 0]);
  assert.deepEqual([...items.slice(32 * 2 + 24, 32 * 2 + 28)], [0.1, 0.2, 0.3, 9].map(Math.fround));
  const [vertices] = meshes[2].slice(1);
  assert.deepEqual([...vertices.slice(22, 29)], [2, 2, 0, 0, 3, 3, 3]);
});

test("a blink rewrites only the positions of the face that moved", () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera(27, 16 / 9, 0.05, 200);
  camera.position.z = 5;
  const g = new BoxGeometry();
  const count = g.attributes.position.count;
  g.morphAttributes.position = [
    new Float32BufferAttribute(new Float32Array(count * 3).fill(0.5), 3),
  ];
  g.morphTargetsRelative = true;
  const face = new Mesh(g, new MeshStandardMaterial());
  scene.add(face);
  const meshes = [],
    updates = [];
  const pack = stream(
    {
      mesh: (_, data) => meshes.push(data.slice()),
      update: (_, data) => updates.push(data.slice()),
    },
    { ...screen, properties: { get: () => ({}) } },
  );
  pack(scene, camera);
  pack(scene, camera);
  assert.equal(updates.length, 0);
  face.morphTargetInfluences[0] = 0.5;
  pack(scene, camera);
  assert.deepEqual([...updates[0].slice(0, 3)], [0.75, 0.75, 0.75]);
  assert.deepEqual([...updates[0].slice(3, 34)], [...meshes[0].slice(3, 34)]);
  face.morphTargetInfluences[0] = 0;
  pack(scene, camera);
  assert.deepEqual([...updates[1]], [...meshes[0]]);
  pack(scene, camera);
  assert.equal(updates.length, 2);
});
