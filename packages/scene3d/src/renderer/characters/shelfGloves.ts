import { Box3, Color, Matrix4, Mesh, Vector3 } from "three";

import rest from "../../motion/skeletonRest.json";
import type { QualityLevel, ShelfGlove } from "../types";
import { assemble } from "./assemble";
import type { CharacterAssets } from "./assets";
import { createKitMaterial } from "./kitMaterial";
import { glovePaint } from "./outfit";

// Recover the hand frame used by the equipment exporter. In shelf coordinates the
// fingertips point along the board, the little finger down and the palm out.
const hand = rest.hands.hand_l;
const along = new Vector3().fromArray(hand.direction).normalize();
const palm = new Vector3().fromArray(hand.palm).normalize();
const up = new Vector3().crossVectors(palm, along).normalize();
const intoShelf = new Matrix4()
  .makeBasis(along, up, new Vector3().crossVectors(along, up))
  .transpose();

const leather = [0x9a5a2c, 0x7a4021, 0xb27a43];

/** One stationary kit mesh for both dugouts, using the already loaded fielding gloves. */
export const shelfGloves = (
  assets: CharacterAssets,
  quality: QualityLevel,
  places: readonly ShelfGlove[],
) => {
  const parts = assets.levels.get(quality === "high" || quality === "ultra" ? "near" : "mid");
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
    // The little-finger edge slopes toward the cuff. Roll the tips down so the
    // cuff and the finger padding both bear on the board.
    const turn = new Matrix4()
      .makeRotationZ(-0.24)
      .multiply(new Matrix4().makeRotationX(-place.tilt))
      .multiply(intoShelf);
    const yaw = new Matrix4().makeRotationY(place.yaw);
    const paint = glovePaint(leather[Math.floor(place.tone * leather.length)] ?? leather[0]!);
    const hide = new Color(paint.base),
      lace = new Color(paint.trim);
    // Find the actual supporting vertex after tilting. The wrist is off-centre.
    bounds.makeEmpty();
    for (let i = first; i < last; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(turn);
      bounds.expandByPoint(v);
      position.setXYZ(i, v.x, v.y, v.z);
      v.fromBufferAttribute(normal, i).transformDirection(turn).transformDirection(yaw);
      normal.setXYZ(i, v.x, v.y, v.z);
      color.setXYZ(i, hide.r, hide.g, hide.b);
      trim.setXYZ(i, lace.r, lace.g, lace.b);
    }
    const centre = bounds.getCenter(new Vector3());
    centre.y = bounds.min.y;
    const base = new Vector3(...place.base);
    for (let i = first; i < last; i++) {
      v.fromBufferAttribute(position, i).sub(centre).applyMatrix4(yaw).add(base);
      position.setXYZ(i, v.x, v.y, v.z);
    }
  }
  const material = createKitMaterial(assets.textures, null, [0, 0, 0], null);
  const mesh = new Mesh(geometry, material);
  mesh.name = "dugout-gloves";
  mesh.receiveShadow = true;
  mesh.castShadow = quality !== "low";
  return mesh;
};
