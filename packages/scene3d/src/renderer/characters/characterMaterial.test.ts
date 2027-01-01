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
import { createKitMaterial, SHOULDER, SLEEVE_STRIPES, UPPER_ARM } from "./kitMaterial";
import { createSkinMaterial } from "./skinMaterial";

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

const shadersOf = (material: MeshStandardMaterial) => {
  const { vertexShader, fragmentShader } = ShaderLib.physical;
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as never);
  return shader;
};
const compile = (material: MeshStandardMaterial): string => shadersOf(material).fragmentShader;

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

it("lets less light into creases of the skin and under a brim, and none of it doubles up", () => {
  const textures = new Proxy({}, { get: () => new Texture() }) as CharacterTextures;
  const { vertexShader, fragmentShader } = shadersOf(
    createSkinMaterial({
      textures,
      face: { color: new Texture(), normal: new Texture() },
      identity: { tint: 1, beard: [0, 0, 0], drawnBeard: 0 },
      hat: "cap",
    }),
  );
  // Read before it is used, and used once all light is added up.
  const order = [
    "float bend( sampler2D bumps",
    "open = 1.0 + ",
    "#include <lights_fragment_end>",
    "reflectedLight.indirectDiffuse *= around;",
    "vec3 totalDiffuse",
  ].map((text) => fragmentShader.indexOf(text));
  expect(order).not.toContain(-1);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  // Where light only grazes the skin, the shadow is looked up farther out.
  expect(vertexShader).toContain(
    "shadowNormalBias * ( 1.0 + 2.0 * smoothstep( 1.5, 1.54, rest.y )",
  );
});
