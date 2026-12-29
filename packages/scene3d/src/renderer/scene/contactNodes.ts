import { attribute, dot, max, varying } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

/** Same signed UV disc and quadratic opacity as contactMaterial's fragment shader. */
export function contactNodes() {
  const material = new MeshBasicNodeMaterial({
    color: 0,
    fog: false,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetUnits: -1,
  });
  const uv = varying(attribute("uv", "vec2"));
  const strength = varying(attribute("strength", "float"));
  const edge = max(dot(uv, uv).oneMinus(), 0);
  material.opacityNode = strength.mul(edge).mul(edge);
  return material;
}
