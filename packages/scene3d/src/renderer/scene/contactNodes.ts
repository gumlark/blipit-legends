import {
  attribute,
  dot,
  max,
  mix,
  output,
  smoothstep,
  step,
  transformNormalToView,
  varying,
  vec3,
  vec4,
} from "three/tsl";
import { ShadowNodeMaterial } from "three/webgpu";

/** Same signed UV disc and quadratic opacity as contactMaterial's fragment shader. */
export function contactNodes() {
  const material = new ShadowNodeMaterial({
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
  const dark = strength.x.mul(
    mix(edge.mul(edge), smoothstep(strength.y, 1, uv.length()).oneMinus(), step(0.001, strength.y)),
  );
  // Three multiplies opacity by occlusion for ShadowNodeMaterial. Subtract
  // that part from the projected ball shadow only, leaving ambient contact.
  material.opacityNode = dark;
  material.normalNode = transformNormalToView(vec3(0, 1, 0));
  const covered = output.a.mul(step(0.5, strength.z));
  material.outputNode = vec4(0, 0, 0, dark.sub(covered));
  return material;
}
