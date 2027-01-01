/** Home plate, which gets dirty as it is played on and clean again as the umpire brushes it. */
import { type Material, Mesh, MeshStandardMaterial, Vector2 } from "three";

import { MeshBuilder } from "./meshBuilder";

/** Half the width of the plate, metres. */
const HALF = 0.2159;

export const createHomePlate = (paint?: (state: Vector2, half: number) => Material) => {
  const b = new MeshBuilder();
  const white = "#e9e6df";
  const y = 0.012;
  const w = HALF;
  b.quad([w, y, -w], [w, y, -2 * w], [-w, y, -2 * w], [-w, y, -w], white);
  b.quad([0, y, 0], [w, y, -w], [-w, y, -w], [0, y, 0], white);
  /** How dirty it is, and how far across the brush has come, both 0 to 1. */
  const plate = { value: new Vector2() };
  const material = paint?.(plate.value, HALF) ?? glPlate(plate);
  const mesh = new Mesh(b.build(), material);
  mesh.receiveShadow = true;
  return {
    mesh,
    /** A completed sweep leaves no dirt for the next play. */
    show(dirt: number, brushed = 0): void {
      plate.value.set(brushed >= 1 ? 0 : dirt, brushed >= 1 ? 0 : brushed);
    },
    dispose(): void {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
};

function glPlate(plate: { value: Vector2 }) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.plate = plate;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPlate;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlate = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec2 plate;
varying vec2 vPlate;
float plateHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float plateNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(plateHash(i), plateHash(i + vec2(1.0, 0.0)), f.x), mix(plateHash(i + vec2(0.0, 1.0)), plateHash(i + 1.0), f.x), f.y);
}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  // Patches of clay, thickest toward the edges, with grit among them.
  float patches = plateNoise(vPlate * 17.0) * 0.6 + plateNoise(vPlate * 55.0) * 0.4;
  float crumbs = plateNoise(vPlate * 210.0) - 0.5;
  float edge = smoothstep(0.5, 1.0, abs(vPlate.x) / ${HALF}) * 0.25;
  float left = smoothstep(plate.y - 0.06, plate.y + 0.06, (vPlate.x / ${HALF} + 1.0) * 0.5);
  // A good third of it is brown when the umpire finds it too dirty, at 0.4.
  float clean = 1.0 - pow(plate.x, 0.52);
  float covered = smoothstep(clean - 0.05, clean + 0.4, patches + edge + crumbs * 0.22) * (plate.y > 0.0 ? left : 1.0);
  float grit = step(1.0 - plate.x * 0.25, plateHash(floor(vPlate * 260.0))) * (plate.y > 0.0 ? left : 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.135, 0.058, 0.026) * (0.85 + 0.3 * patches + 0.7 * crumbs), max(covered * 0.96, grit * 0.7));
}`,
      );
  };
  return material;
}
