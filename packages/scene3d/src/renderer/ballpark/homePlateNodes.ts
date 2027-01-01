import type { Vector2 } from "three";
import {
  abs,
  attribute,
  dot,
  floor,
  fract,
  max,
  mix,
  positionGeometry,
  sin,
  smoothstep,
  step,
  uniform,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";

const hash = (p: Node<"vec2">) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));

function noise(p: Node<"vec2">) {
  const i = floor(p);
  const f = smoothstep(vec2(0), vec2(1), fract(p));
  return mix(
    mix(hash(i), hash(i.add(vec2(1, 0))), f.x),
    mix(hash(i.add(vec2(0, 1))), hash(i.add(1)), f.x),
    f.y,
  );
}

/** Same clay and moving brush edge as homePlate.ts, driven by the play's plate state. */
export function homePlateNodes(state: Vector2, half: number) {
  const material = new MeshStandardNodeMaterial({ roughness: 0.6 });
  const plate = uniform(state);
  const at = varying(positionGeometry.xz);
  const patches = noise(at.mul(17))
    .mul(0.6)
    .add(noise(at.mul(55)).mul(0.4));
  const crumbs = noise(at.mul(210)).sub(0.5);
  const across = at.x.div(half);
  const edge = smoothstep(0.5, 1, abs(across)).mul(0.25);
  const left = smoothstep(plate.y.sub(0.06), plate.y.add(0.06), across.add(1).mul(0.5));
  const unbrushed = max(step(plate.y, 0), left);
  const clean = plate.x.pow(0.52).oneMinus();
  const covered = smoothstep(
    clean.sub(0.05),
    clean.add(0.4),
    patches.add(edge).add(crumbs.mul(0.22)),
  );
  const grit = step(plate.x.mul(0.25).oneMinus(), hash(floor(at.mul(260))));
  const clay = vec3(0.135, 0.058, 0.026).mul(patches.mul(0.3).add(crumbs.mul(0.7)).add(0.85));
  const amount = max(covered.mul(0.96), grit.mul(0.7)).mul(unbrushed);
  material.colorNode = mix(varying(attribute("color", "vec3")), clay, amount);
  return material;
}
