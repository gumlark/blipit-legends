import { STITCHES } from "@blipit/scene3d/field/seam";
import { Vector3 } from "three";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import {
  abs,
  attribute,
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  fract,
  fwidth,
  materialColor,
  materialEmissive,
  materialRoughness,
  max,
  min,
  mix,
  normalGeometry,
  normalViewGeometry,
  normalize,
  positionView,
  positionViewDirection,
  sign,
  sin,
  smoothstep,
  uniform,
  varying,
  vec2,
  vec3,
} from "three/tsl";

type Scalar = Node<"float">;

function within(a: number, b: number, x: Scalar, width: Scalar) {
  const start = clamp(x.sub(a).div(width).add(0.5), 0, 1);
  const end = clamp(x.negate().add(b).div(width).add(0.5), 0, 1);
  return start.mul(end);
}

function grain(p: Node<"vec3">) {
  return sin(p.x.mul(91).add(sin(p.y.mul(67)).mul(2)))
    .mul(sin(p.y.mul(83).add(sin(p.z.mul(71)).mul(2))))
    .mul(sin(p.z.mul(97).add(sin(p.x.mul(59)).mul(2))));
}

// View-space surface gradient. Take derivatives unconditionally, including across
// the transition where the stitching becomes too small to perturb the normal.
function bumped(height: Scalar, felt: Scalar) {
  const n = normalViewGeometry;
  const dx = dFdx(positionView);
  const dy = dFdy(positionView);
  const r1 = cross(dy, n);
  const r2 = cross(n, dx);
  const det = dot(dx, r1);
  const slope = r1.mul(dFdx(height)).add(r2.mul(dFdy(height))).mul(sign(det));
  const raised = normalize(n.mul(max(abs(det), 1e-16)).sub(slope));
  return normalize(mix(n, raised, felt));
}

/** Node equivalent of scene/baseball's sew shader for both Three.js backends. */
export function sewnBall() {
  const material = new MeshStandardNodeMaterial({
    color: "#bfb7a7",
    emissive: "#ffffff",
    roughness: 0.55,
  });
  // BallView writes the local rotation during the shutter into this same vector.
  const smear = uniform(new Vector3());
  material.userData.smear = { value: smear.value };
  const way = attribute("way", "vec3");
  const moved = cross(smear, normalGeometry);
  const blur = varying(
    vec2(dot(moved, way).mul(STITCHES / 12), dot(moved, cross(normalGeometry, way))),
  );
  const seam = varying(attribute("seam", "vec2"));
  const cover = varying(normalGeometry);
  const width = max(fwidth(seam), vec2(1e-4)).add(abs(blur));
  const facing = dot(normalViewGeometry, positionViewDirection);
  const felt = smoothstep(0.02, 0.07, width.y)
    .oneMinus()
    .mul(smoothstep(0.25, 0.7, width.x).oneMinus())
    .mul(smoothstep(0.15, 0.5, facing));

  const side = abs(seam.y);
  const along = fract(seam.x.add(side.mul(5.5))).sub(0.5);
  const stitch = within(-0.24, 0.24, along, max(width.x, 0.12));
  const thread = mix(stitch, 0.48, smoothstep(0.5, 1.2, width.x))
    .mul(within(0.012, 0.118, side, width.y));
  const leather = smoothstep(-0.1, 0.5, grain(cover.mul(1.7))).mul(0.025).oneMinus();
  const groove = within(-0.012, 0.012, seam.y, max(width.y, 0.012));
  const dirt = within(-0.14, 0.14, seam.y, max(width.y, 0.05));
  const base = materialColor.mul(leather)
    .mul(groove.mul(felt).mul(0.45).oneMinus())
    .mul(dirt.mul(felt).mul(0.14).oneMinus());
  const red = thread.mul(smoothstep(0.02, 0.09, width.y).mul(1.1).add(1));
  const color = mix(base, vec3(0.42, 0.012, 0.022), min(red, 1));
  // The signed offset can be negative. Squaring by multiplication avoids
  // undefined pow(negative, 2) on the WebGL path.
  const offset = side.sub(0.055).div(0.045);
  const ridge = exp(offset.mul(offset).negate()).mul(0.0009)
    .add(thread.mul(0.00045))
    .add(grain(cover.mul(1.6)).mul(0.000006));
  material.colorNode = color;
  material.emissiveNode = materialEmissive.mul(color);
  material.normalNode = bumped(ridge, felt);
  material.roughnessNode = mix(materialRoughness, 0.85, thread);
  return material;
}
