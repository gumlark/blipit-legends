import { DoubleSide, type Texture } from "three";
import {
  abs,
  attribute,
  float,
  fwidth,
  length,
  max,
  min,
  mix,
  positionLocal,
  smoothstep,
  step,
  texture,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";

import { FIRST, RUBBER_DISTANCE } from "../../field/geometry";
import { MOUND_CENTRE_Z, MOUND_RADIUS } from "../../field/ground";
import type { CharacterMaterials } from "../characters/character";

// Read the same sheets as assemble.ts. Keep each actor's face, dye and kit mask,
// without the GL-only stitching, printed lettering, beard, dirt and sweat layers.
export const playerNodes: CharacterMaterials = {
  skin: ({ face, textures, identity }) => {
    const skin = new MeshStandardNodeMaterial({ roughness: 0.68 });
    const sheet = varying(float(attribute("sheet", "uint")));
    const dye = varying(attribute("color", "vec3"));
    const photo = texture(face.color).rgb.mul(identity.tint);
    const arm = texture(textures.arm).rgb.mul(2);
    skin.colorNode = dye.mul(mix(photo, arm, step(0.5, sheet)));
    return skin;
  },
  kit: (textures) => {
    const kit = new MeshStandardNodeMaterial({ side: DoubleSide });
    const sheet = varying(float(attribute("sheet", "uint")));
    const dye = varying(attribute("color", "vec3"));
    const trim = varying(attribute("trim", "vec4"));
    const gear = texture(textures.kitMask).rgb;
    const cloth = texture(textures.cloth).r.mul(1.05);
    const fabric = step(0.5, sheet);
    const plain = step(2.5, sheet);
    const shade = mix(mix(gear.r, cloth, fabric), 1, plain);
    kit.colorNode = mix(dye, trim.rgb, gear.g.mul(fabric.oneMinus())).mul(shade);
    // The plain sheet carries roughness in trim.a, including glossy helmets.
    kit.roughnessNode = mix(mix(gear.b, 0.92, fabric), trim.a, plain);
    return kit;
  },
};

// Subset of groundShader's signed distances in metres. Keep the chalk, bags,
// foul lines and dirt fixed in field space through zooms and camera cuts.
export function fieldNodes(grass: Texture, clay: Texture, bullpen: boolean) {
  const field = new MeshStandardNodeMaterial({ roughness: 1 });
  const p = positionLocal.xz;
  const a = p.x.sub(p.y).mul(Math.SQRT1_2);
  const b = p.x.negate().sub(p.y).mul(Math.SQRT1_2);
  const ft = 0.3048;
  const path = Math.hypot(...FIRST);
  const square = max(min(a, b).negate(), max(a, b).sub(path)).add(3 * ft);
  const corners = min(
    min(length(vec2(a.sub(path), b)), length(vec2(a, b.sub(path)))),
    length(vec2(a, b).sub(path)),
  );
  const inner = max(square, corners.negate().add(13 * ft));
  const arc = length(p.add(vec2(0, RUBBER_DISTANCE))).sub(95 * ft);
  const outer = max(arc, min(a, b).negate().sub(2.3));
  const cut = max(max(outer, inner.negate()), max(a, b).negate().add(21));
  const lane = max(max(abs(min(a, b)).sub(3.2 * ft), max(a, b).sub(21)), max(a, b).negate());
  const home = length(p).sub(13 * ft);
  const mound = length(p.sub(vec2(0, MOUND_CENTRE_Z))).sub(MOUND_RADIUS);
  const distance = bullpen
    ? varying(attribute("dirt", "float"))
    : min(min(home, mound), min(lane, cut));
  const earth = smoothstep(-0.04, 0.04, distance).oneMinus();
  const turf = texture(grass, p.mul(0.62)).rgb.mul(vec3(0.16, 0.336, 0.052));
  const soil = texture(clay, p.mul(0.55)).rgb.mul(vec3(0.68, 0.364, 0.2));
  const base = mix(turf, soil, earth);
  const edge = min(a, b);
  const width = max(0.005, fwidth(edge).mul(0.5));
  const band = smoothstep(width.negate(), width, abs(edge.sub(0.051)).sub(0.051)).oneMinus();
  const chalk = step(1.2, max(a, b))
    .mul(band)
    .mul(min(width.reciprocal().mul(0.051), 1));
  field.colorNode = bullpen ? base : mix(base, vec3(0.8, 0.79, 0.76), chalk);
  return field;
}
