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

it("keeps batting glove coverage, leather wear and cap stitching in the native materials", async () => {
  const { playerNodes } = await import("../ballpark/previewNodes");
  const textures = new Proxy({}, { get: () => new Texture() }) as CharacterTextures;
  const skin = playerNodes.skin({
    textures,
    face: { color: new Texture(), normal: new Texture() },
    identity: { tint: 1, beard: [0, 0, 0], drawnBeard: 0 },
    hat: "helmet",
  }) as import("three/webgpu").MeshStandardNodeMaterial;
  const kit = playerNodes.kit(
    textures,
    null,
    [0, 0, 0],
    null,
  ) as import("three/webgpu").MeshStandardNodeMaterial;
  const inputs = (node: typeof kit.metalnessNode) => {
    const found = new Set<unknown>();
    node?.traverse((n) => {
      if ("getAttributeName" in n && typeof n.getAttributeName === "function")
        found.add(n.getAttributeName());
      if ("method" in n) found.add(n.method);
      if ("value" in n) found.add(n.value);
    });
    return found;
  };
  try {
    for (const node of [skin.colorNode, skin.roughnessNode]) {
      expect(inputs(node)).toContain("trim");
    }
    const color = inputs(kit.colorNode);
    expect(color).toContain("pow");
    expect(color).toContain(0.45);
    expect(color).toContain(1.765);
    expect(color).toContain(0.0065);
    expect(inputs(kit.metalnessNode)).toContain("max");
  } finally {
    skin.dispose();
    kit.dispose();
  }
});

it("adds the player's live give to the skinned kit with the mask in bind coordinates", async () => {
  const { playerNodes } = await import("../ballpark/previewNodes");
  const { positionLocal } = await import("three/tsl");
  const textures = new Proxy({}, { get: () => new Texture() }) as CharacterTextures;
  const give = { value: new Vector3() };
  const wear = { amount: { value: new Vector3() }, seed: 0 };
  const kit = playerNodes.kit(textures, null, [0, 0, 0], {
    ...wear,
    give,
  }) as import("three/webgpu").MeshStandardNodeMaterial;
  const still = playerNodes.kit(
    textures,
    null,
    [0, 0, 0],
    wear,
  ) as import("three/webgpu").MeshStandardNodeMaterial;
  try {
    expect(still.positionNode).toBeNull();
    expect(kit.positionNode).toBeTruthy();
    const inputs = new Set<unknown>();
    let ramps = 0;
    kit.positionNode?.traverse((node) => {
      inputs.add(node);
      if ("value" in node) inputs.add(node.value);
      if ("method" in node && node.method === "smoothstep") ramps++;
      if ("getAttributeName" in node && typeof node.getAttributeName === "function")
        inputs.add(node.getAttributeName());
    });
    expect(inputs.has(positionLocal)).toBe(true);
    expect(inputs.has("rest")).toBe(true);
    expect(ramps).toBe(4);
    for (const edge of [0.95, 1.12, 1.2, 1.4, -0.02, 0.1, 0.16, 0.24]) {
      expect(inputs.has(edge)).toBe(true);
    }
    // The actor changes the same vector after the material has been built.
    give.value.set(0.02, 0, 0);
    expect(inputs.has(give.value)).toBe(true);
    expect(inputs.has(wear.amount.value)).toBe(false);
  } finally {
    kit.dispose();
    still.dispose();
  }
});
