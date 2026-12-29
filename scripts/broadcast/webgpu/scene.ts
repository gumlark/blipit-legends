import { teamLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import { BAG_HALF, FIRST } from "@blipit/scene3d/field/geometry";
import { REST_SKELETON, solvePose } from "@blipit/scene3d/motion";
import { ATMOSPHERES } from "@blipit/scene3d/renderer/ballpark/sky";
import { loadCharacterLibrary } from "@blipit/scene3d/renderer/characters";
import people from "../../../packages/scene3d/src/renderer/characters/people.json";
import { baseballShape } from "@blipit/scene3d/renderer/scene/baseball";
import {
  contactSources,
  shadowBall,
  type Span,
} from "@blipit/scene3d/renderer/scene/contactSources";
import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SkinnedMesh,
  SRGBColorSpace,
  TextureLoader,
} from "three";

import { bagX, type Fixture, type Moment, sample } from "./fixture";

export const width = 1280;
export const height = 720;

// Preserve the real skeleton, vertex dyes and equipment. Use portable PBR materials on BOTH
// paths. The production kit's onBeforeCompile reads helmet roughness from the plain sheet.
function dress(mesh: SkinnedMesh) {
  const geometry = mesh.geometry;
  const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide });
  mesh.material = cloth;
  if (!geometry.hasAttribute("decal")) {
    // Face vertices encode under-brim shade only; restore the selected face's base tone.
    const sheet = geometry.getAttribute("sheet");
    const color = geometry.getAttribute("color");
    const [r, g, b] = people[0].tone;
    for (let i = 0; i < sheet.count; i++) {
      if (sheet.getX(i) !== 0) continue;
      const shade = color.getX(i);
      color.setXYZ(i, r * shade, g * shade, b * shade);
    }
    cloth.roughness = 0.68;
    return;
  }
  const sheet = geometry.getAttribute("sheet");
  const trim = geometry.getAttribute("trim");
  const index = geometry.index!;
  const shell = cloth.clone();
  shell.roughness = 0.3;
  mesh.material = [cloth, shell];
  let start = 0,
    material = 0;
  for (let i = 0; i < index.count; i += 3) {
    const v = index.getX(i);
    const next = sheet.getX(v) === 3 && Math.abs(trim.getW(v) - 0.3) < 0.001 ? 1 : 0;
    if (next === material) continue;
    if (i > start) geometry.addGroup(start, i - start, material);
    start = i;
    material = next;
  }
  geometry.addGroup(start, index.count - start, material);
}

// Reuse the broadcast's actual world-space contact sources. No GLSL or physics corrections.
function contacts(scene: Scene) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "black");
  fade.addColorStop(1, "transparent");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const map = new CanvasTexture(canvas);
  const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const pool = Array.from({ length: 24 }, () => {
    const patch = new Mesh(
      plane,
      new MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    );
    scene.add(patch);
    return patch;
  });
  let count = 0;
  const span: Span = (a, b, radius) => {
    const x = (a.x + b.x) / 2,
      z = (a.z + b.z) / 2;
    const onBag = (Math.abs(x - bagX) + Math.abs(z - FIRST[1])) / Math.SQRT2 < BAG_HALF;
    const surface = onBag ? 0.064 : 0;
    const gap = Math.max(0, Math.min(a.y, b.y) - surface);
    if (gap >= radius || count === pool.length) return;
    const patch = pool[count++];
    patch.visible = true;
    patch.position.set(x, surface + 0.002, z);
    patch.rotation.y = Math.atan2(a.z - b.z, b.x - a.x);
    patch.scale.set(2 * radius + Math.hypot(b.x - a.x, b.z - a.z), 1, 2 * radius);
    patch.material.opacity = 0.42 * (1 - gap / radius) ** 2;
  };
  return () => {
    scene.updateMatrixWorld(true);
    count = 0;
    for (const root of scene.children) if (root.visible) contactSources.get(root)?.(span);
    for (let i = count; i < pool.length; i++) pool[i].visible = false;
  };
}

// Three writes backend-specific render targets and camera coordinates onto shadows.
export function createKey() {
  const key = new DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.setScalar(1024);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0001;
  key.shadow.normalBias = 0.003;
  return key;
}

export async function createScene(fixture: Fixture) {
  const scene = new Scene();
  const loader = new TextureLoader();
  const [library, grass, dirt] = await Promise.all([
    loadCharacterLibrary({ quality: "medium", baseUrl: "/", faces: [people[0].face] }),
    loader.loadAsync("/broadcast/ballpark/photos/grass.webp"),
    loader.loadAsync("/broadcast/ballpark/photos/clay.webp"),
  ]);
  const looks = teamLooks(fixture.catch.script.event.before);
  const players = fixture.actors.map((actor) => {
    const character = library.create({
      ...actor.equipment,
      kind: "player",
      id: actor.playerId ?? actor.role,
      passing: true,
      look: looks[actor.team!],
      throws: actor.throws,
      jerseyName: "",
      jerseyNumber: "0",
      catcherGear: false,
      physique: actor.physique,
    });
    character.object.traverse((mesh) => {
      if (mesh instanceof SkinnedMesh) dress(mesh);
    });
    scene.add(character.object);
    return character;
  });

  for (const map of [grass, dirt]) {
    map.colorSpace = SRGBColorSpace;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.setScalar(map === grass ? 42 : 3);
  }
  const turf = new Mesh(
    new PlaneGeometry(180, 180),
    new MeshStandardMaterial({ map: grass, roughness: 0.96 }),
  );
  const clay = new Mesh(
    new CircleGeometry(3.7, 80),
    new MeshStandardMaterial({ map: dirt, roughness: 0.82 }),
  );
  turf.rotation.x = clay.rotation.x = -Math.PI / 2;
  clay.position.set(bagX, 0, FIRST[1]);
  // Keep both receiving surfaces at the physical plane without z fighting.
  clay.material.polygonOffset = true;
  clay.material.polygonOffsetFactor = -1;
  clay.material.polygonOffsetUnits = -1;
  const bag = new Mesh(
    new BoxGeometry(2 * BAG_HALF, 0.064, 2 * BAG_HALF),
    new MeshStandardMaterial({ color: "#e9e6df", roughness: 0.7 }),
  );
  bag.position.set(bagX, 0.032, FIRST[1]);
  bag.rotation.y = Math.PI / 4;
  const ball = new Mesh(
    baseballShape().clone(),
    new MeshStandardMaterial({ color: "#bfb7a7", roughness: 0.62 }),
  );
  shadowBall(ball);
  turf.receiveShadow = clay.receiveShadow = ball.receiveShadow = bag.receiveShadow = true;
  ball.castShadow = bag.castShadow = true;
  let previous: DirectionalLight | undefined;
  const sky = new HemisphereLight();
  const bounce = new HemisphereLight(0);
  const fill = new DirectionalLight("#eaf0ff", 1.5);
  const back = new DirectionalLight("#eaf0ff", 0.55);
  fill.position.set(0.4, 0.6, 0.75);
  back.position.set(0.1, 0.7, -0.8);
  scene.add(turf, clay, ball, bag, sky, bounce, fill, back);
  const shade = contacts(scene);
  const landing = sample(fixture, "bounce", 0).ball;
  // A camera-external shade card puts the recorded bounce on a hard shadow boundary.
  // Its long edge runs across the ball's travel, never changing the ball or its light response.
  const card = new Mesh(new BoxGeometry(4, 0.01, 8), new MeshBasicMaterial());
  card.castShadow = true;
  const before = sample(fixture, "bounce", -1).ball;
  const after = sample(fixture, "bounce", 1).ball;
  card.rotation.y = Math.atan2(before[2] - after[2], after[0] - before[0]);
  scene.add(card);
  return {
    scene,
    frame(
      camera: PerspectiveCamera,
      key: DirectionalLight,
      light: "day" | "night",
      moment: Moment,
      offset: number,
    ) {
      if (key !== previous) {
        if (previous) scene.remove(previous, previous.target);
        scene.add(key, key.target);
        previous = key;
      }
      const { poses, ...facts } = sample(fixture, moment, offset);
      const hop = moment === "bounce";
      const [x, y, z] = hop ? landing : [bagX, 0.85, FIRST[1]];
      camera.position.set(x + (hop ? 2 : 4), hop ? 0.8 : 1.65, z + (hop ? 2.8 : 5));
      camera.lookAt(x, hop ? 0.32 : y, z);
      const a = ATMOSPHERES[light];
      card.visible = hop;
      if (hop) {
        card.position.set(...landing).addScaledVector(a.sun, 5 / a.sun.y);
        card.translateX(2);
      }
      scene.background = new Color(a.horizon);
      key.target.position.set(x, 0, z);
      key.position.copy(key.target.position).addScaledVector(a.sun, 15);
      key.color.set(a.sunColor);
      key.intensity = a.sunPower;
      sky.color.set(a.skyLight);
      sky.groundColor.set(a.ground);
      sky.intensity = a.skyFill + 0.9;
      bounce.groundColor.set(a.bounceColor);
      bounce.intensity = a.bounce;
      fill.visible = back.visible = light === "night";
      ball.position.fromArray(facts.ball);
      players.forEach((player, i) => {
        player.object.visible = !hop;
        if (hop) return;
        const { root, pose, scale, onBall } = poses[i];
        player.object.position.set(root.at[0], 0, root.at[1]);
        player.object.rotation.y = root.yaw;
        player.object.scale.setScalar(scale);
        player.applyPose(solvePose(pose, REST_SKELETON));
        player.setBall?.(fixture.actors[i].throws === "R" ? "r" : "l", onBall);
      });
      shade();
      return facts;
    },
  };
}
