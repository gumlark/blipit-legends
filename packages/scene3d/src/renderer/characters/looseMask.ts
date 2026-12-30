import { Mesh } from "three";

import { MASK_CENTER } from "../../timeline/headgear";
import { movesByItself } from "../finish/moving";
import type { QualityLevel, TeamLook } from "../types";
import { assemble } from "./assemble";
import type { CharacterAssets } from "./assets";
import { createIdentity } from "./identity";
import { createKitMaterial } from "./kitMaterial";
import { createOutfit } from "./outfit";

/** A catcher's mask that nobody wears, turning about its own middle. */
export const looseMask = (assets: CharacterAssets, quality: QualityLevel, look: TeamLook) => {
  const parts = assets.levels.get(quality === "low" ? "mid" : "near");
  if (!parts?.get("mask")) return null;
  const outfit = createOutfit(
    {
      id: "mask",
      kind: "player",
      look,
      jerseyName: "",
      jerseyNumber: "",
      head: "mask",
      glove: "none",
      throws: "R",
      catcherGear: true,
    },
    createIdentity({ id: "mask", kind: "player" }),
  );
  const geometry = assemble(parts, [{ part: "mask" }], outfit, {}, true);
  geometry.deleteAttribute("skinIndex");
  geometry.deleteAttribute("skinWeight");
  geometry.translate(-MASK_CENTER[0], -MASK_CENTER[1], -MASK_CENTER[2]);
  const material = createKitMaterial(assets.textures, null, [0, 0, 0], null);
  // It flies and is carried, so it stays sharp when the camera swings along with it.
  const mesh = new Mesh(geometry, movesByItself(material));
  mesh.name = "loose-mask";
  mesh.castShadow = quality !== "low";
  mesh.receiveShadow = true;
  return mesh;
};
