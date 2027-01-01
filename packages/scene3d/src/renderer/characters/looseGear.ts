import { Mesh } from "three";

import { CENTER, type Gear, isMask } from "../../timeline/headgear";
import { movesByItself } from "../finish/moving";
import type { QualityLevel, TeamLook } from "../types";
import { assemble } from "./assemble";
import type { CharacterAssets } from "./assets";
import type { CharacterMaterials } from "./character";
import { bindCrown } from "./crown";
import { createIdentity } from "./identity";
import { createKitMaterial } from "./kitMaterial";
import { createOutfit } from "./outfit";

const PIECES: Partial<Record<Gear, readonly string[]>> = {
  hockey: ["hockey_shell", "hockey_cage"],
};

/** A mask, a helmet or a cap that nobody wears, turning about its own middle. */
export const looseGear = (
  assets: CharacterAssets,
  quality: QualityLevel,
  { look, head, earFlap }: { look: TeamLook | null; head: Gear; earFlap?: "l" | "r" },
  materials?: CharacterMaterials,
) => {
  const parts = assets.levels.get(quality === "low" ? "mid" : "near");
  const pieces = PIECES[head] ?? [head];
  if (!parts || !pieces.every((part) => parts.has(part))) return null;
  const outfit = createOutfit(
    {
      id: head,
      kind: look ? "player" : "umpire",
      look,
      jerseyName: "",
      jerseyNumber: "",
      head,
      glove: "none",
      throws: "R",
      catcherGear: isMask(head),
    },
    createIdentity({ id: head, kind: "player" }),
  );
  const geometry = assemble(
    parts,
    pieces.map((part) => ({ part, mirrored: earFlap === "r" })),
    outfit,
    {},
    true,
  );
  geometry.deleteAttribute("skinIndex");
  geometry.deleteAttribute("skinWeight");
  const [x, y, z] = CENTER[head];
  geometry.translate(-x, -y, -z);
  if (head === "cap") bindCrown(geometry);
  materials?.prepareGeometry?.(geometry);
  const material = (materials?.kit ?? createKitMaterial)(assets.textures, null, [0, 0, 0], null);
  // It flies and is carried, so it stays sharp when the camera swings along with it.
  const mesh = new Mesh(geometry, materials ? material : movesByItself(material));
  mesh.name = `loose-${head}`;
  mesh.castShadow = quality !== "low";
  mesh.receiveShadow = true;
  return mesh;
};
