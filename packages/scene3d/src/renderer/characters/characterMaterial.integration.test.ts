import {
  Matrix4,
  MeshStandardMaterial,
  ShaderLib,
  Texture,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { expect, it } from "vitest";

import type { CharacterTextures } from "./assets";
import { createKitMaterial } from "./kitMaterial";
import { createSkinMaterial } from "./skinMaterial";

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

it("moves the belly under the jersey by the give it is handed", () => {
  const textures = new Proxy({}, { get: () => new Texture() }) as CharacterTextures;
  const give = { value: new Vector3(0.02, 0, 0) };
  const amount = { value: new Vector3() };
  const shader = shadersOf(createKitMaterial(textures, null, [0, 0, 0], { amount, seed: 0, give }));
  expect(shader.vertexShader).toContain("transformed += give * smoothstep(");
  expect((shader.uniforms as { give: unknown }).give).toBe(give);
  // Follow the compiled order at a fully weighted point on the belly.
  const turn = new Matrix4().makeRotationY(Math.PI / 2);
  const rest = new Vector3(0, 1.15, 0.13);
  const placed = rest.clone();
  for (const line of shader.vertexShader.split("\n")) {
    if (line.includes("#include <skinning_vertex>")) placed.applyMatrix4(turn);
    if (line.includes("transformed += give *")) placed.add(give.value);
    if (line.includes("#include <project_vertex>")) break;
  }
  const shift = placed.sub(rest.clone().applyMatrix4(turn));
  expect(shift.x).toBeCloseTo(0.02, 6);
  expect(shift.z).toBeCloseTo(0, 6);
});
