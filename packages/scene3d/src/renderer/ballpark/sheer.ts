import { DoubleSide, MeshStandardMaterial, type Texture } from "three";

/** Netting, chain link and the like: a picture with holes, seen from both sides. */
export const sheer = (map: Texture, color: string, opacity: number): MeshStandardMaterial =>
  new MeshStandardMaterial({
    map,
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    roughness: 0.9,
  });
