import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
} from "three";

import { movesByItself } from "../../finish/moving";
import { STRANDS, strandsOf } from "./strands";

export type HairLay = "straight" | "curly";

/**
 * Hair is drawn as layers of skin that stand off a little further each, and every layer keeps only
 * the hairs that reach it. `color.a` says how high a hair must be, so one material serves any
 * color, length and thickness.
 */
const HAIR = /* glsl */ `
#ifdef USE_MAP
float strand = texture2D( map, vMapUv, - 0.7 ).r;
if ( strand < vColor.a ) discard;
diffuseColor.rgb *= vColor.rgb * ( 0.32 + 0.95 * strand );
#endif
`;

const materials = new Map<HairLay, MeshStandardMaterial>();

export const hairMaterial = (lay: HairLay): MeshStandardMaterial => {
  const known = materials.get(lay);
  if (known) return known;
  const heights = strandsOf(lay);
  const data = new Uint8Array(STRANDS * STRANDS * 4);
  heights.forEach((height, i) => data.fill(255 * height, i * 4, i * 4 + 4));
  const map = new DataTexture(data, STRANDS, STRANDS);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const material = new MeshStandardMaterial({
    map,
    vertexColors: true,
    side: DoubleSide,
    roughness: lay === "straight" ? 0.72 : 0.92,
  });
  movesByItself(material);
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <map_fragment>", HAIR)
      .replace("#include <color_fragment>", "");
  };
  material.customProgramCacheKey = () => "broadcast-character-hair";
  materials.set(lay, material);
  return material;
};

/** Lets go of what all hair shares; it is made again when next needed. */
export const disposeHair = (): void => {
  for (const material of materials.values()) {
    material.map?.dispose();
    material.dispose();
  }
  materials.clear();
};
