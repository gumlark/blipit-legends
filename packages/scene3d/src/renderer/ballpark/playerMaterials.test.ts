import { Color, Vector3 } from "three";
import {
  cameraPosition,
  materialColor,
  materialEmissive,
  materialRoughness,
  output,
  positionView,
  tangentGeometry,
} from "three/tsl";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { expect, it, vi } from "vitest";

import type { CharacterTextures } from "../characters/assets";
import { contactNodes } from "../scene/contactNodes";
import { sewnBall } from "../scene/sewnBall";
import { inputsOf, textureToken } from "./nodeDoubles.testHelper";
import { playerNodes } from "./previewNodes";

vi.mock("three/tsl", async () => (await import("./nodeDoubles.testHelper")).tsl);
vi.mock("three/webgpu", async () => (await import("./nodeDoubles.testHelper")).webgpu);

const textures: CharacterTextures = {
  kitNormal: textureToken(),
  kitMask: textureToken(),
  cloth: textureToken(),
  clothNormal: textureToken(),
  arm: textureToken(),
  armNormal: textureToken(),
  beards: textureToken(),
  leagueMark: textureToken(),
  baldSkin: textureToken(),
  baldNormal: textureToken(),
};

it("turns individual strands to the lens without changing hair color", () => {
  const hair = playerNodes.hair() as MeshStandardNodeMaterial;
  for (const source of [cameraPosition, tangentGeometry, "wide"]) {
    expect(inputsOf(hair.positionNode).has(source)).toBe(true);
    expect(inputsOf(hair.colorNode).has(source)).toBe(false);
  }
  expect(inputsOf(hair.colorNode).has("tone")).toBe(true);
});

it("separates portrait and arm relief from photographed skin and beard colors", () => {
  const face = { color: textureToken(), normal: textureToken() };
  const skin = playerNodes.skin({
    face,
    textures,
    identity: { tint: 1, beard: [0, 0, 0], drawnBeard: 0 },
    hat: "cap",
  }) as MeshStandardNodeMaterial;
  const color = inputsOf(skin.colorNode);
  const normals = inputsOf(skin.normalNode);
  for (const map of [face.normal, textures.armNormal]) {
    expect(normals.has(map)).toBe(true);
    expect(color.has(map)).toBe(false);
  }
  for (const map of [face.color, textures.arm, textures.beards]) {
    expect(color.has(map)).toBe(true);
    expect(normals.has(map)).toBe(false);
  }
});

it.each([true, false])("reserves club crests for the printed kit, printed = %s", (printed) => {
  const decals = { map: textureToken(), inks: Array.from({ length: 4 }, () => new Color()) };
  const team = {
    map: { value: textureToken() },
    shown: { value: new Vector3() },
    chest: { value: new Vector3() },
  };
  const kit = playerNodes.kit(
    textures,
    printed ? decals : null,
    [0, 0, printed ? 1 : 0],
    printed ? { amount: { value: new Vector3() }, seed: 2 } : null,
    undefined,
    printed ? team : null,
  ) as MeshStandardNodeMaterial;
  const dye = inputsOf(kit.colorNode);
  const finish = inputsOf(kit.roughnessNode);
  expect(dye.has(decals.map)).toBe(printed);
  expect(finish.has(decals.map)).toBe(false);
  expect(finish.has(team.map.value)).toBe(printed);
  expect(finish.has(textures.leagueMark)).toBe(true);
  expect(inputsOf(kit.metalnessNode).has(team.map.value)).toBe(false);
});

it("leaves contact opacity independent of the shadow already drawn on the ground", () => {
  const patch = contactNodes();
  expect(inputsOf(patch.opacityNode).has(output)).toBe(false);
  expect(inputsOf(patch.outputNode).has(output)).toBe(true);
  expect(inputsOf(patch.outputNode).has(patch.opacityNode)).toBe(true);
  expect(patch.polygonOffset).toBe(true);
  expect(patch.polygonOffsetUnits).toBeLessThan(0);
  expect(patch.toneMapped).toBe(false);
});

it("changes baseball glow and gloss independently without flattening the raised stitch", () => {
  const ball = sewnBall();
  const normal = inputsOf(ball.normalNode);
  expect(normal.has(positionView)).toBe(true);
  expect(normal.has("seam")).toBe(true);
  expect(normal.has("way")).toBe(true);
  expect(normal.has(materialColor)).toBe(false);
  expect(inputsOf(ball.colorNode).has(materialEmissive)).toBe(false);
  expect(inputsOf(ball.emissiveNode).has(materialEmissive)).toBe(true);
  expect(inputsOf(ball.roughnessNode).has(materialRoughness)).toBe(true);
  expect(inputsOf(ball.roughnessNode).has(materialEmissive)).toBe(false);
});
