import { BufferAttribute, BufferGeometry, Mesh } from "three";

import { smooth } from "../../motion/vec";
import { GEAR, type Gear } from "../../timeline/headgear";
import { movesByItself } from "../finish/moving";
import type { QualityLevel, TeamLook } from "../types";
import { assemble } from "./assemble";
import type { CharacterAssets } from "./assets";
import { createIdentity } from "./identity";
import { createKitMaterial } from "./kitMaterial";
import { createOutfit } from "./outfit";

/** Metres on the reference body above which a cap is cloth: its band and its brim keep their shape. */
const BAND = 1.76;
/** Share of the crown's height that is lost where it falls in, and at the stiffer front. */
const FALLS_IN = { back: 0.62, front: 0.25 };
/** Folds in the cloth: from where to where, metres from the middle, how wide and how deep. */
const FOLDS = [
  { from: [-0.075, 0.06], to: [0.05, 0.075], wide: 0.016, deep: 0.017 },
  { from: [0.065, 0.075], to: [0.02, -0.03], wide: 0.02, deep: 0.02 },
  { from: [-0.06, -0.01], to: [0.0, 0.03], wide: 0.022, deep: 0.014 },
] as const;
const foldAt = (x: number, z: number): number => {
  let deep = 0;
  for (const { from, to, wide, deep: most } of FOLDS) {
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const along = ((x - from[0]) * dx + (z - from[1]) * dz) / (dx * dx + dz * dz);
    const near = Math.min(1, Math.max(0, along));
    const away = Math.hypot(x - from[0] - dx * near, z - from[1] - dz * near) / wide;
    deep += most * Math.exp(-away * away);
  }
  return deep;
};

/** How a cap without a head in it falls in, as a morph target. */
const slumpOf = (geometry: BufferGeometry): BufferAttribute => {
  const { position } = geometry.attributes;
  const moved = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i) - BAND, position.getZ(i)];
    if (y <= 0) continue;
    const front = smooth((z - 0.06) / 0.08);
    const share = FALLS_IN.back + (FALLS_IN.front - FALLS_IN.back) * front;
    moved[i * 3 + 1] = -y * share - foldAt(x, z) * smooth(y / 0.06);
  }
  return new BufferAttribute(moved, 3);
};

/** How the light falls differently on the cloth once it has fallen in. */
const turnedBy = (geometry: BufferGeometry, slump: BufferAttribute): BufferAttribute => {
  const { position } = geometry.attributes;
  const [before, after] = [new Float32Array(position.count * 3), new Float32Array(slump.array)];
  for (let i = 0; i < position.count; i++) {
    before.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
  }
  for (let i = 0; i < after.length; i++) after[i] += before[i];
  const [flat, fallen] = [before, after].map((points) => {
    const copy = new BufferGeometry().setIndex(geometry.index);
    copy.setAttribute("position", new BufferAttribute(points, 3));
    copy.computeVertexNormals();
    return copy.attributes.normal.array;
  });
  return new BufferAttribute(
    Float32Array.from(fallen, (value, i) => value - flat[i]),
    3,
  );
};

/** A mask, a helmet or a cap that nobody wears, turning about its own middle. */
export const looseGear = (
  assets: CharacterAssets,
  quality: QualityLevel,
  { look, head, earFlap }: { look: TeamLook; head: Gear; earFlap?: "l" | "r" },
) => {
  const parts = assets.levels.get(quality === "low" ? "mid" : "near");
  if (!parts?.get(head)) return null;
  const outfit = createOutfit(
    {
      id: head,
      kind: "player",
      look,
      jerseyName: "",
      jerseyNumber: "",
      head,
      glove: "none",
      throws: "R",
      catcherGear: head === "mask",
    },
    createIdentity({ id: head, kind: "player" }),
  );
  const geometry = assemble(parts, [{ part: head, mirrored: earFlap === "r" }], outfit, {}, true);
  geometry.deleteAttribute("skinIndex");
  geometry.deleteAttribute("skinWeight");
  if (head === "cap") {
    const slump = slumpOf(geometry);
    geometry.morphAttributes.position = [slump];
    geometry.morphAttributes.normal = [turnedBy(geometry, slump)];
    geometry.morphTargetsRelative = true;
  }
  const [x, y, z] = GEAR[head].center;
  geometry.translate(-x, -y, -z);
  const material = createKitMaterial(assets.textures, null, [0, 0, 0], null);
  // It flies and is carried, so it stays sharp when the camera swings along with it.
  const mesh = new Mesh(geometry, movesByItself(material));
  mesh.name = `loose-${head}`;
  mesh.castShadow = quality !== "low";
  mesh.receiveShadow = true;
  return mesh;
};
