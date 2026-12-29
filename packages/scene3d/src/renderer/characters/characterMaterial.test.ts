import {
  Color,
  MeshStandardMaterial,
  ShaderLib,
  Texture,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { expect, it } from "vitest";

import type { CharacterTextures } from "./assets";
import { createKitMaterial } from "./kitMaterial";

it("uses the live team artwork and photographed cloth in the native TV material", async () => {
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
    ]) {
      expect(inputs.has(value)).toBe(true);
    }
  } finally {
    kit.dispose();
  }
});

const compile = (material: MeshStandardMaterial): string => {
  const { vertexShader, fragmentShader } = ShaderLib.physical;
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as never);
  return shader.fragmentShader;
};

it("finds every line of three's shader that the uniform replaces", () => {
  const textures = new Proxy({}, { get: () => new Texture() }) as CharacterTextures;
  const written = compile(
    createKitMaterial(textures, null, [0, 0, 0], { amount: { value: new Vector3() }, seed: 0 }),
  );
  // Folded cloth is turned towards the eye before it is lit.
  expect(written).toContain("vec3 toEye = normalize( vViewPosition );");
  expect(written.indexOf("vec3 toEye")).toBeLessThan(
    written.indexOf("#include <lights_physical_fragment>"),
  );
  expect(written).toContain("gl_FrontFacing || (");
  expect(written).toContain("RE_Direct_Cloth( const in");
  expect(written).toContain("vec3 neutral = diffuseColor.rgb");
  expect(written).toContain("texture2D( clothNormal, vNormalMapUv )");
  expect(written).toContain("float roughnessFactor = detail.b;");
  expect(written).toContain("float metalnessFactor = metal;");
});
