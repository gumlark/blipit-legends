import {
  attribute,
  cameraWorldMatrix,
  clamp,
  dot,
  fract,
  length,
  max,
  mix,
  positionGeometry,
  sin,
  smoothstep,
  step,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";

// The same instance streams and sampled wind, moisture and wear as DustView and ScuffView.
export const dustNodes = {
  cloud() {
    const material = new MeshStandardNodeMaterial({
      roughness: 1,
      transparent: true,
      depthWrite: false,
    });
    const cloud = attribute("cloud", "vec4");
    const tint = attribute("tint", "vec4");
    const direction = cameraWorldMatrix.mul(vec4(positionGeometry.xy, 0, 0)).xyz;
    const centre = cloud.xyz.add(direction.mul(cloud.w));
    material.positionNode = centre;
    const puff = varying(vec3(positionGeometry.xy, fract(cloud.w.mul(91.7).add(tint.r)).mul(6)));
    const edge = max(0, dot(puff.xy, puff.xy).oneMinus());
    const curl = sin(puff.x.mul(4.1).add(puff.z))
      .mul(sin(puff.y.mul(4.7).sub(puff.z)))
      .add(
        sin(puff.x.mul(9.3).sub(puff.z.mul(2)))
          .mul(sin(puff.y.mul(8.1).add(puff.z)))
          .mul(0.5),
      );
    material.colorNode = varying(tint.rgb);
    material.opacityNode = varying(tint.a)
      .mul(edge)
      .mul(edge)
      .mul(curl.mul(0.45).add(1))
      .mul(smoothstep(-0.02, 0.1, varying(centre.y)));
    return material;
  },
  scuff() {
    const material = new MeshStandardNodeMaterial({
      roughness: 1,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const press = varying(attribute("press", "vec2"));
    const spot = varying(positionGeometry.xz.mul(2));
    const rim = length(spot);
    const dent = smoothstep(0.6, 1, rim).oneMinus().mul(0.62);
    const stud = fract(spot.mul(vec2(2, 3.5)).add(0.5)).sub(0.5);
    const studs = press.y
      .mul(smoothstep(0.16, 0.3, length(stud)).oneMinus())
      .mul(smoothstep(0.7, 0.95, rim).oneMinus());
    const lip = smoothstep(0.55, 0.8, rim)
      .mul(smoothstep(0.85, 1, rim).oneMinus())
      .mul(step(0, spot.y));
    material.colorNode = mix(vec3(0.07, 0.033, 0.017), vec3(0.3, 0.17, 0.1), lip);
    material.opacityNode = press.x.mul(clamp(dent.add(studs.mul(0.5)).add(lip.mul(0.35)), 0, 0.8));
    return material;
  },
};
