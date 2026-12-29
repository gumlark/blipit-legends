import { basesGeometry, moundGeometry } from "@blipit/scene3d/renderer/ballpark/ground.ts?kiss3d";
import { BAG_HALF, FIRST } from "@blipit/scene3d/field/geometry";
import { BallView } from "@blipit/scene3d/renderer/scene/BallView";
import {
  Float32BufferAttribute,
  BoxGeometry,
  CircleGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  RepeatWrapping,
} from "three";
import { bagX, sample } from "../webgpu/fixture";
import { contacts } from "../webgpu/shadows";
import { binary } from "./actors.mjs";

// Only the portable mesh and PBR inputs go to Kiss3d. No Three drawing context.
function surface(geometry, roughness, color, map, repeat) {
  if (map) {
    map.colorSpace = SRGBColorSpace;
    map.wrapS = map.wrapT = RepeatWrapping;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, repeat * uv.getX(i), repeat * uv.getY(i));
  }
  return new Mesh(geometry, new MeshStandardMaterial({ roughness, color, map: map ?? null }));
}

export async function field(fixture, scene, assets, batter) {
  const view = new BallView(scene);
  const ball = scene.children.at(-1);
  const shade = contacts(scene);
  const patches = scene.children.at(-1);
  const landing = sample(fixture, "bounce", 0).ball;
  const before = sample(fixture, "bounce", -1).ball;
  const after = sample(fixture, "bounce", 1).ball;
  const card = surface(new BoxGeometry(4, 0.01, 8), 1, 0xffffff);
  card.rotation.y = Math.atan2(before[2] - after[2], after[0] - before[0]);
  const turf = surface(new PlaneGeometry(180, 180), 0.96, 0xffffff, assets.grassPhoto, 42);
  const clay = surface(new CircleGeometry(3.7, 80), 0.82, 0xffffff, assets.dirtPhoto, 3);
  turf.rotation.x = clay.rotation.x = -Math.PI / 2;
  turf.position.y = -0.001;
  clay.position.set(bagX, 0, FIRST[1]);
  const bag = surface(new BoxGeometry(2 * BAG_HALF, 0.064, 2 * BAG_HALF), 0.7, "#e9e6df");
  bag.position.set(bagX, 0.032, FIRST[1]);
  bag.rotation.y = Math.PI / 4;
  batter.setBat([0, 1, 0]);
  let bat;
  batter.object.traverse((o) => {
    if (o.isMesh && !o.isSkinnedMesh && o.visible) bat = o;
  });
  if (!bat) throw Error("Missing held bat");
  batter.setBat(null);
  const wood = bat.geometry.clone();
  const leather = ball.geometry.clone();
  for (const geometry of [wood, leather])
    for (const key of Object.keys(geometry.attributes))
      if (!["position", "normal"].includes(key)) geometry.deleteAttribute(key);
  const park = new Scene();
  park.add(
    turf,
    clay,
    bag,
    surface(leather, 0.55, ball.material.color),
    card,
    surface(wood, 0.55, 0xc49462),
  );
  const mound = moundGeometry();
  const xyz = mound.attributes.position;
  const uv = new Float32BufferAttribute(new Float32Array(2 * xyz.count), 2);
  for (let i = 0; i < xyz.count; i++) uv.setXY(i, xyz.getX(i) / 7.4, -xyz.getZ(i) / 7.4);
  mound.setAttribute("uv", uv);
  const home = clay.clone();
  home.position.set(0, 0, 0);
  const bases = basesGeometry();
  bases.deleteAttribute("color");
  park.add(new Mesh(mound, clay.material), home, surface(bases, 0.7, "#e9e6df"));
  const bytes = await binary(park);

  // Pack 16 strengths of the actual reference radial falloff into one strip.
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < 16; i++) {
    ctx.globalAlpha = i / 15;
    ctx.drawImage(patches.material.map.image, 64 * i, 0);
  }
  const blob = await new Promise((resolve) => canvas.toBlob(resolve));
  const fade = new Uint8Array(await blob.arrayBuffer());
  return {
    view,
    ball,
    card,
    landing,
    bat,
    bytes,
    fade,
    update() {
      shade.update();
      const {
        attributes: { position, uv, color },
        drawRange: { count },
      } = patches.geometry;
      const data = new Float32Array(count * 5);
      for (let i = 0; i < count; i++) {
        const slot = Math.round((color.getW(i) * 15) / 0.42);
        data.set(
          [
            position.getX(i),
            position.getY(i),
            position.getZ(i),
            (slot + uv.getX(i)) / 16,
            uv.getY(i),
          ],
          5 * i,
        );
      }
      return data;
    },
  };
}
