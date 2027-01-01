import { attribute, dot, max, mix, smoothstep, step, varying } from "three/tsl";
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
  const strength = varying(attribute("strength", "vec3"));
  const edge = max(dot(uv, uv).oneMinus(), 0);
  material.opacityNode = strength.x.mul(
    mix(edge.mul(edge), smoothstep(strength.y, 1, uv.length()).oneMinus(), step(0.001, strength.y)),
  );
  return material;
}
