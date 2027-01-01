import { Color, Texture, Vector3 } from "three";
import { expect, it } from "vitest";

import type { CharacterTextures } from "./assets";
import { SHOULDER, SLEEVE_STRIPES, UPPER_ARM } from "./kitMaterial";

it("uses the team artwork, arm pattern and photographed cloth in the native TV material", async () => {
  const { playerNodes } = await import("../ballpark/previewNodes");
  const team = {
    map: { value: new Texture() },
    shown: { value: new Vector3() },
    chest: { value: new Vector3() },
  };
  const textures = new Proxy(
    { leagueMark: new Texture(), clothNormal: new Texture() },
    {
      get: (target, key) => Reflect.get(target, key) ?? new Texture(),
    },
  ) as CharacterTextures;
  const kit = playerNodes.kit(
    textures,
    { map: new Texture(), inks: Array.from({ length: 4 }, () => new Color()) },
    [1, 1, 1],
    { amount: { value: new Vector3() }, seed: 0 },
    undefined,
    team,
  ) as import("three/webgpu").MeshStandardNodeMaterial;
  try {
    const inputs = new Set<unknown>();
    for (const node of [kit.colorNode, kit.normalNode]) {
      node?.traverse((n) => {
        if ("value" in n) inputs.add(n.value);
      });
    }
    for (const value of [
      team.map.value,
      team.shown.value,
      team.chest.value,
      textures.leagueMark,
      textures.clothNormal,
      SHOULDER,
      UPPER_ARM,
      SLEEVE_STRIPES,
    ]) {
      expect(inputs.has(value)).toBe(true);
    }
  } finally {
    kit.dispose();
  }
});
