import { Box3, Color, Matrix3, Matrix4, Mesh, Vector3 } from "three";

import rest from "../../motion/skeletonRest.json";
import type { QualityLevel, ShelfGlove } from "../types";
import { assemble } from "./assemble";
import type { CharacterAssets } from "./assets";
import type { CharacterMaterials } from "./character";
import { createKitMaterial } from "./kitMaterial";

// Recover the hand frame used by the equipment exporter. In shelf coordinates the
// fingertips point along the board, the little finger down and the palm out.
const hand = rest.hands.hand_l;
const along = new Vector3().fromArray(hand.direction).normalize();
const palm = new Vector3().fromArray(hand.palm).normalize();
const up = new Vector3().crossVectors(palm, along).normalize();
const intoShelf = new Matrix4()
  .makeBasis(along, up, new Vector3().crossVectors(along, up))
  .transpose();

const wrist = new Vector3().fromArray(rest.bones.hand_l.position);
const leather = [
  { hide: 0xb8783e, lace: 0x3b2017 },
  { hide: 0x592f23, lace: 0xd4a46c },
  { hide: 0x2e2522, lace: 0xc58b52 },
  { hide: 0x91412a, lace: 0x37190f },
];

// The empty glove settles lower than a gloved hand. The cuff and finger pads
// sit on different vertices in the two scans. Each pair is the roll and pitch
// of their supporting plane in radians, measured after tipping the pocket.
const poses = {
  pocket: { tip: -1.65, yaw: 0, near: [-0.002, -0.057], mid: [0.019, 0.099] },
  fingers: { tip: -2.5, yaw: 0.3, near: [0.189, -0.047], mid: [0.125, 0.02] },
  wrist: { tip: 1.42, yaw: 1.43, near: [0.287, -0.248], mid: [0.226, -0.2] },
} as const;

/** One stationary kit mesh for both dugouts, using the already loaded fielding gloves. */
export const shelfGloves = (
  assets: CharacterAssets,
  quality: QualityLevel,
  places: readonly ShelfGlove[],
  materials?: CharacterMaterials,
) => {
  const level = quality === "high" || quality === "ultra" ? "near" : "mid";
  const parts = assets.levels.get(level);
  const glove = parts?.get("glove");
  if (!parts || !glove || !places.length) return null;
  const pieces = places.map(() => ({ part: "glove" }));
  const geometry = assemble(
    parts,
    pieces,
    { skin: [], kit: pieces, paints: {}, trimming: [0, 0, 0] },
    {},
    true,
  );
  geometry.deleteAttribute("skinIndex");
  geometry.deleteAttribute("skinWeight");
  const { position, normal, color, trim } = geometry.attributes;
  const v = new Vector3();
  const bounds = new Box3();
  for (const [slot, place] of places.entries()) {
    const first = slot * glove.count;
    const last = first + glove.count;
    const pose = poses[place.pose];
    const [roll, pitch] = pose[level];
    const turn = new Matrix4()
      .makeScale(1, 0.78, 1)
      .multiply(new Matrix4().makeRotationY(pose.yaw))
      .multiply(new Matrix4().makeRotationX(pitch))
      .multiply(new Matrix4().makeRotationZ(roll))
      .multiply(new Matrix4().makeRotationX(pose.tip));
    const yaw = new Matrix4().makeRotationY(place.yaw);
    const normals = new Matrix3().getNormalMatrix(yaw.clone().multiply(turn).multiply(intoShelf));
    const paint = leather[Math.floor(place.tone * leather.length)] ?? leather[0]!;
    const hide = new Color(paint.hide),
      lace = new Color(paint.lace);
    // Find the actual supporting vertex after tilting. The wrist is off-centre.
    bounds.makeEmpty();
    for (let i = first; i < last; i++) {
      v.fromBufferAttribute(position, i).sub(wrist).applyMatrix4(intoShelf);
      // Light falls off inside the empty cuff, even without dynamic shadows.
      const opening = Math.hypot(v.y / 0.068, (v.z + 0.018) / 0.054);
      const light = Math.min(1, 0.06 + opening ** 4 + (Math.max(0, v.x) / 0.08) ** 4);
      v.applyMatrix4(turn);
      bounds.expandByPoint(v);
      position.setXYZ(i, v.x, v.y, v.z);
      v.fromBufferAttribute(normal, i).applyNormalMatrix(normals);
      normal.setXYZ(i, v.x, v.y, v.z);
      color.setXYZ(i, hide.r * light, hide.g * light, hide.b * light);
      trim.setXYZ(i, lace.r * light, lace.g * light, lace.b * light);
    }
    const centre = bounds.getCenter(new Vector3());
    centre.y = bounds.min.y;
    const base = new Vector3(...place.base);
    for (let i = first; i < last; i++) {
      v.fromBufferAttribute(position, i).sub(centre).applyMatrix4(yaw).add(base);
      position.setXYZ(i, v.x, v.y, v.z);
    }
  }
  // Pack the finished hide and laces only after the last per-glove colour change.
  materials?.prepareGeometry?.(geometry);
  const material = (materials?.kit ?? createKitMaterial)(assets.textures, null, [0, 0, 0], null);
  const mesh = new Mesh(geometry, material);
  mesh.name = "dugout-gloves";
  mesh.receiveShadow = true;
  mesh.castShadow = quality !== "low";
  return mesh;
};
