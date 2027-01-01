import { DoubleSide, Texture, Vector3 } from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { expect, it } from "vitest";

import type { CharacterTextures } from "../characters/assets";
import { inputsOf } from "./materialInputs.testHelper";
import { playerNodes } from "./previewNodes";

it("keeps wear on the kit dye and the two relief maps on the normals", () => {
  const textures: CharacterTextures = {
    kitNormal: new Texture(),
    kitMask: new Texture(),
    cloth: new Texture(),
    clothNormal: new Texture(),
    arm: new Texture(),
    armNormal: new Texture(),
    beards: new Texture(),
    leagueMark: new Texture(),
    baldSkin: new Texture(),
    baldNormal: new Texture(),
  };
  const amount = { value: new Vector3() };
  const dirt = { amount, seed: 0 };
  for (const wear of [dirt, null]) {
    const kit = playerNodes.kit(textures, null, [0, 0, 0], wear) as MeshStandardNodeMaterial;
    try {
      const dye = inputsOf(kit.colorNode);
      const normal = inputsOf(kit.normalNode);
      expect(dye.has(amount.value)).toBe(wear !== null);
      expect(dye.has(textures.kitMask)).toBe(true);
      expect(dye.has(textures.cloth)).toBe(true);
      expect(normal.has(textures.clothNormal)).toBe(true);
      expect(normal.has(textures.kitNormal)).toBe(true);
      expect(normal.has(amount.value)).toBe(false);
      expect(kit.side).toBe(DoubleSide);
    } finally {
      kit.dispose();
    }
  }
  for (const texture of Object.values(textures)) texture.dispose();
});
