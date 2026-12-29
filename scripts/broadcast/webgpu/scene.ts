import { teamLooks } from "../../../packages/broadcast/src/renderer/scene/teamLooks";
import { BAG_HALF, FIRST } from "@blipit/scene3d/field/geometry";
import { REST_SKELETON, solvePose } from "@blipit/scene3d/motion";
import { ATMOSPHERES } from "@blipit/scene3d/renderer/ballpark/sky";
import { loadCharacterLibrary } from "@blipit/scene3d/renderer/characters";
import people from "../../../packages/scene3d/src/renderer/characters/people.json";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { BallView } from "@blipit/scene3d/renderer/scene/BallView";
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Material,
  FogExp2,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SkinnedMesh,
  SRGBColorSpace,
  TextureLoader,
} from "three";

import { bagX, type Fixture, type Moment, sample } from "./fixture";

import { environment, type Capture } from "./lighting";
import { contacts } from "./shadows";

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

// Three writes backend-specific render targets and camera coordinates onto shadows.
function createKey() {
  const key = new DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.setScalar(2048);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0001;
  key.shadow.normalBias = 0.003;
  return key;
}

export async function loadAssets() {
  const loader = new TextureLoader();
  const [library, grassPhoto, dirtPhoto] = await Promise.all([
    loadCharacterLibrary({ quality: "medium", baseUrl: "/", faces: [people[0].face] }),
    loader.loadAsync("/broadcast/ballpark/photos/grass.webp"),
    loader.loadAsync("/broadcast/ballpark/photos/clay.webp"),
  ]);
  return { library, grassPhoto, dirtPhoto };
}

// Character creation builds independent skinned meshes, skeletons and pose buffers.
// Only CPU inputs are shared. A WebGPU upload may widen a Uint8 skinIndex in place.
export function createScene(
  fixture: Fixture,
  assets: Awaited<ReturnType<typeof loadAssets>>,
  capture: Capture,
  sewnBall?: typeof import("./sewnBall").sewnBall,
) {
  const scene = new Scene();
  const key = createKey();
  const { library, grassPhoto, dirtPhoto } = assets;
  const grass = grassPhoto.clone(),
    dirt = dirtPhoto.clone();
  const clothing = new Set<Material>();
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
      if (mesh instanceof SkinnedMesh) {
        dress(mesh);
        for (const m of [mesh.material].flat()) clothing.add(m);
      }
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
  // BallView owns the distance response, grounding and soft shadow source.
  // Keep the production GLSL seams on the reference path and the node graph on
  // both experimental paths. The pilot renders directly without PictureFinish.
  const ballView = new BallView(scene);
  const ball = scene.children.at(-1);
  if (!(ball instanceof Mesh) || !(ball.material instanceof MeshStandardMaterial))
    throw Error("Unexpected BallView mesh");
  ball.geometry = ball.geometry.clone();
  if (sewnBall) {
    ball.material.dispose();
    ball.material = sewnBall();
  } else {
    ball.material.onBeforeRender = MeshStandardMaterial.prototype.onBeforeRender;
  }
  turf.receiveShadow = clay.receiveShadow = bag.receiveShadow = true;
  bag.castShadow = true;
  const sky = new HemisphereLight();
  const bounce = new HemisphereLight(0);
  const fill = new DirectionalLight("#eaf0ff", 1.5);
  const back = new DirectionalLight("#eaf0ff", 0.55);
  fill.position.set(0.4, 0.6, 0.75);
  back.position.set(0.1, 0.7, -0.8);
  scene.add(turf, clay, bag, sky, bounce, fill, back, key, key.target);
  const probe = environment(scene, capture);
  let settled: string | undefined;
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
    resetLight() {
      probe.clear();
      settled = undefined;
    },
    dispose() {
      probe.dispose();
      key.shadow.dispose();
      shade.dispose();
      ballView.dispose();
      for (const player of players) player.dispose();
      for (const m of clothing) m.dispose();
      for (const mesh of [clay, turf, bag, card]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      grass.dispose();
      dirt.dispose();
    },
    frame(
      camera: PerspectiveCamera,
      light: "day" | "night",
      moment: Moment,
      offset: number,
      close: boolean,
    ) {
      const { poses, ...facts } = sample(fixture, moment, offset);
      const hop = moment === "bounce";
      const [x, y, z] = hop ? landing : [bagX, 0.85, FIRST[1]];
      if (close) {
        const [bx, by, bz] = facts.ball;
        camera.position.set(bx + 0.45, by + 0.35, bz + 0.85);
        camera.lookAt(bx, by, bz);
      } else {
        camera.position.set(x + (hop ? 2 : 4), hop ? 0.8 : 1.65, z + (hop ? 2.8 : 5));
        camera.lookAt(x, hop ? 0.32 : y, z);
      }
      const a = ATMOSPHERES[light];

      key.target.position.set(x, 0, z);
      key.position.copy(key.target.position).addScaledVector(a.sun, 15);
      if (settled !== light) {
        scene.background = new Color(a.horizon);
        scene.fog = new FogExp2(a.fogColor, a.fogDensity);
        key.shadow.radius = a.floodlights > 0.8 ? 1.8 : 1;
        key.color.set(a.sunColor);
        key.intensity = a.sunPower;
        sky.color.set(a.skyLight);
        sky.groundColor.set(a.ground);
        sky.intensity = a.skyFill + 0.9;
        bounce.groundColor.set(a.bounceColor);
        bounce.intensity = a.bounce;
        fill.visible = back.visible = light === "night";
        card.visible = ball.visible = false;
        for (const player of players) player.object.visible = false;
        shade.hide();
        sky.visible = true;
        key.castShadow = false;
        try {
          probe.settle(light);
          settled = light;
        } finally {
          key.castShadow = true;
          sky.visible = false;
        }
      }
      card.visible = hop;
      if (hop) {
        card.position.set(...landing).addScaledVector(a.sun, 5 / a.sun.y);
        card.translateX(2);
      }
      const { script } = fixture[moment];
      const turned = () => sampleBallTurn(script, script.ball, facts.time);
      ballView.update(facts.ball, { ball: script.ball, time: facts.time, turned }, camera);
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
      shade.update();
      return {
        ...facts,
        displayedBall: ball.position.toArray(),
        ballScale: ball.scale.x,
        glow: ball.material.emissiveIntensity,
        rotation: ball.quaternion.toArray(),
        shutter: ball.material.userData.smear.value.toArray(),
      };
    },
  };
}
