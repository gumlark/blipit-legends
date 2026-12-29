import { teamLooks } from "../../../packages/broadcast/src/renderer/scene/teamLooks";
import { BAG_HALF, FIRST, type Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { basesGeometry, moundGeometry } from "@blipit/scene3d/renderer/ballpark/ground";
import { bottomHand } from "@blipit/scene3d/timeline/sampling";
import { REST_SKELETON, solvePose } from "@blipit/scene3d/motion";
import { createParkLights } from "@blipit/scene3d/renderer/ballpark/parkLights";
import type { QualityLevel } from "@blipit/scene3d/renderer/types";
import { ATMOSPHERES } from "@blipit/scene3d/renderer/ballpark/sky";
import { loadCharacterLibrary } from "@blipit/scene3d/renderer/characters";
import people from "../../../packages/scene3d/src/renderer/characters/people.json";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { BallView } from "@blipit/scene3d/renderer/scene/BallView";
import {
  type BallMaterial,
  baseballMaterial,
  baseballShape,
} from "@blipit/scene3d/renderer/scene/baseball";
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Material,
  Float32BufferAttribute,
  FogExp2,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SkinnedMesh,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
} from "three";

import { shotAt, type Lens } from "./camera.mjs";
import { bagX, type Fixture, type Moment, sample } from "./fixture";

import { environment, type Capture, type Light } from "./lighting";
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
  materials?: { ball: () => BallMaterial; contact: () => Material },
) {
  const scene = new Scene();
  const { library, grassPhoto, dirtPhoto } = assets;
  const grass = grassPhoto.clone(),
    dirt = dirtPhoto.clone();
  const clothing = new Set<Material>();
  const looks = teamLooks(fixture.catch.script.event.before);
  const batMeshes: Mesh[] = [];
  const fitted = new WeakSet<SkinnedMesh>();
  function fit(mesh: SkinnedMesh) {
    if (fitted.has(mesh)) return;
    dress(mesh);
    for (const m of [mesh.material].flat()) clothing.add(m);
    fitted.add(mesh);
  }
  const subject = new Vector3();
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
    // The character creates the bat on first use. Put it through the same
    // portable material path before either renderer can upload the kit.
    if (actor.role === "batter") character.setBat([0, 1, 0], bottomHand(actor));
    character.object.traverse((mesh) => {
      if (mesh instanceof SkinnedMesh) {
        fit(mesh);
      } else if (mesh instanceof Mesh && mesh.geometry.hasAttribute("decal")) {
        mesh.material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
        clothing.add(mesh.material);
        batMeshes.push(mesh);
      }
    });
    if (actor.role === "batter") character.setBat(null);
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
  // Keep these extras out of the original first-base shots and their light probes.
  const mound = new Mesh(moundGeometry(), clay.material.clone());
  const points = mound.geometry.getAttribute("position");
  const uv = new Float32BufferAttribute(new Float32Array(points.count * 2), 2);
  for (let i = 0; i < points.count; i++) uv.setXY(i, points.getX(i) / 7.4, -points.getZ(i) / 7.4);
  mound.geometry.setAttribute("uv", uv);
  const home = new Mesh(clay.geometry.clone(), clay.material.clone());
  home.rotation.x = -Math.PI / 2;
  const bases = new Mesh(
    basesGeometry(),
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
  );
  bases.castShadow = bases.receiveShadow = home.receiveShadow = mound.receiveShadow = true;
  scene.add(mound, home, bases);
  // BallView owns the distance response, grounding and soft shadow source.
  // Keep the production GLSL seams on the reference path and the node graph on
  // both experimental paths. The pilot renders directly without PictureFinish.
  const makeBall = materials?.ball ?? baseballMaterial;
  const ball = new Mesh(baseballShape().clone(), makeBall());
  const ballView = new BallView(scene, ball);
  turf.receiveShadow = clay.receiveShadow = bag.receiveShadow = true;
  bag.castShadow = true;
  scene.add(turf, clay, bag);
  const probe = environment(scene, capture);
  let rig: ReturnType<typeof createParkLights> | undefined;
  let settled: string | undefined;
  function clearLighting() {
    probe.clear();
    settled = undefined;
    if (rig) {
      scene.remove(rig.group);
      rig.key.dispose();
      rig = undefined;
    }
  }
  const shade = contacts(scene, materials?.contact);
  const first: Vec3 = [bagX, 0.064, FIRST[1]];
  const landing = sample(fixture, "bounce", 0).ball;
  const torso = (at: readonly [number, number]): Vec3 => [at[0], 1.15, at[1]];
  const focus: Record<Moment, Vec3> = {
    catch: sample(fixture, "catch", 0).ball,
    force: first,
    bounce: landing,
    pitch: sample(fixture, "pitch", 0).ball,
    bat: sample(fixture, "bat", 0).ball,
    run: torso(sample(fixture, "run", 0).poses[1].root.at),
  };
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
    resetLight: clearLighting,
    resetDetail() {
      // Start every isolated still and pass at the character library's medium
      // initial distance. During a pass, retain normal detail hysteresis.
      for (const player of players) player.setDistance(7);
    },
    dispose() {
      clearLighting();
      probe.dispose();
      shade.dispose();
      ballView.dispose();
      for (const player of players) player.dispose();
      for (const m of clothing) m.dispose();
      for (const mesh of [clay, turf, bag, card, mound, home, bases]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      grass.dispose();
      dirt.dispose();
    },
    frame(
      camera: PerspectiveCamera,
      light: Light,
      moment: Moment,
      offset: number,
      lens: Lens,
      quality: QualityLevel,
    ) {
      const { poses, ...facts } = sample(fixture, moment, offset);
      const hop = moment === "bounce";
      const field = moment === "pitch" || moment === "bat" || moment === "run";
      mound.visible = home.visible = bases.visible = field;
      bag.visible = !field;
      const runner = hop ? first : torso(poses[1].root.at);
      const shot = shotAt(moment, lens, offset, focus[moment], facts.ball, runner, first);
      camera.position.set(...shot.eye);
      camera.lookAt(...shot.aim);
      const a = ATMOSPHERES[light];

      camera.updateMatrixWorld();
      const lighting = light + "/" + quality + "/" + field;
      if (!rig || settled !== lighting) {
        clearLighting();
        rig = createParkLights(quality, a);
        scene.add(rig.group);
        scene.background = new Color(a.horizon);
        scene.fog = new FogExp2(a.fogColor, a.fogDensity);
        card.visible = ball.visible = false;
        for (const player of players) player.object.visible = false;
        shade.hide();
        rig.update(camera);
        rig.key.castShadow = false;
        try {
          probe.settle(light, rig.ambient);
          settled = lighting;
        } finally {
          rig.key.castShadow = true;
          rig.early.visible = false;
        }
      } else {
        rig.update(camera);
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
        const { root, pose, scale, onBall, hasBat } = poses[i];
        player.object.position.set(root.at[0], groundHeight(...root.at), root.at[1]);
        player.object.rotation.y = root.yaw;
        player.object.scale.setScalar(scale);
        const zoom = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((25 * Math.PI) / 180);
        subject.copy(player.object.position);
        subject.y += 1;
        player.setDistance(camera.position.distanceTo(subject) * zoom);
        for (const mesh of player.object.children) if (mesh instanceof SkinnedMesh) fit(mesh);
        player.applyPose(solvePose(pose, REST_SKELETON));
        if (fixture.actors[i].role === "batter")
          player.setBat(hasBat ? pose.batDir : null, bottomHand(fixture.actors[i]));
        player.setBall?.(fixture.actors[i].throws === "R" ? "r" : "l", onBall);
      });
      shade.update();
      return facts;
    },
    // Collect comparison inputs only for displayed frames, outside the timed loop.
    describe() {
      if (!rig) throw Error("Missing frame lighting");
      return {
        keyPosition: rig.key.position.toArray(),
        keyTarget: rig.key.target.position.toArray(),
        keyColorLinear: rig.key.color.toArray(),
        keyIntensity: rig.key.intensity,
        environmentIntensity: scene.environmentIntensity,
        shadowBias: rig.key.shadow.bias,
        shadowNormalBiasM: rig.key.shadow.normalBias,
        contactRanges: shade.ranges(),
        shadeCard: card.visible ? card.matrixWorld.toArray() : null,
        batWorld: players[1].object.visible
          ? (batMeshes.find((bat) => bat.visible)?.matrixWorld.toArray() ?? null)
          : null,
        actors: players.flatMap((player, i) => {
          if (!player.object.visible) return [];
          const mesh = player.object.children.find(
            (child): child is SkinnedMesh =>
              child instanceof SkinnedMesh && child.visible && child.geometry.hasAttribute("decal"),
          );
          if (!mesh) throw Error("No visible skinned kit");
          const { geometry } = mesh;
          const available = geometry.index?.count ?? geometry.getAttribute("position").count;
          const { start, count } = geometry.drawRange;
          const joints = mesh.skeleton.bones
            .filter((bone) => /^(hand|foot)_[lr]$/.test(bone.name))
            .map((bone) => ({ name: bone.name, world: bone.matrixWorld.toArray() }));
          return [
            {
              role: fixture.actors[i].role,
              world: player.object.matrixWorld.toArray(),
              bones: mesh.skeleton.bones.length,
              vertices: geometry.getAttribute("position").count,
              kitRange: {
                start,
                count: Math.min(count, available - start),
                indexed: !!geometry.index,
                groups: geometry.groups.length,
              },
              joints,
            },
          ];
        }),
        displayedBall: ball.position.toArray(),
        ballScale: ball.scale.x,
        shadowSize: rig.key.shadow.mapSize.x,
        shadowSpanM: rig.key.shadow.camera.right * 2,
        glow: ball.material.emissiveIntensity,
        rotation: ball.quaternion.toArray(),
        shutter: ball.material.userData.smear.value.toArray(),
      };
    },
  };
}
