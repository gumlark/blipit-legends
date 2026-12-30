import { Mesh } from "three";

import { CENTER, type Gear } from "../../timeline/headgear";
import { movesByItself } from "../finish/moving";
import type { QualityLevel, TeamLook } from "../types";
import { assemble } from "./assemble";
import type { CharacterAssets } from "./assets";
import { bindCrown } from "./crown";
import { createIdentity } from "./identity";
import { createKitMaterial } from "./kitMaterial";
import { createOutfit } from "./outfit";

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
  const [x, y, z] = CENTER[head];
  geometry.translate(-x, -y, -z);
  if (head === "cap") bindCrown(geometry);
  const material = createKitMaterial(assets.textures, null, [0, 0, 0], null);
  // It flies and is carried, so it stays sharp when the camera swings along with it.
  const mesh = new Mesh(geometry, movesByItself(material));
  mesh.name = `loose-${head}`;
  mesh.castShadow = quality !== "low";
  mesh.receiveShadow = true;
  return mesh;
};
