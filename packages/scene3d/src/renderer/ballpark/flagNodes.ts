import { DoubleSide } from "three";
import {
  attribute,
  clamp,
  cos,
  cross,
  faceDirection,
  mix,
  normalize,
  positionGeometry,
  positionLocal,
  reference,
  sin,
  smoothstep,
  texture,
  transformNormalToView,
  uv,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";

import type { FlagInputs } from "./flags";

/** The same cloth as flags.ts. The park advances the clock, including reduced motion and replay. */
export function flagNodes({ map, wind, fly, beat }: FlagInputs) {
  const material = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.85 });
  const own = attribute("own", "vec2");
  const size = attribute("flagSize", "vec2");
  const direction = reference("value", "vec2", wind);
  const reach = reference("value", "float", fly);
  const drift = reference("value", "float", beat).add(own.x);
  const gust = sin(drift.mul(0.31))
    .mul(0.13)
    .add(1)
    .add(sin(drift.mul(0.83)).mul(0.07));
  const lift = clamp(reach.mul(gust), 0, 1);
  const turn = sin(drift.mul(0.23)).mul(0.16).mul(reach);
  const along = direction
    .mul(cos(turn))
    .add(vec2(direction.y.negate(), direction.x).mul(sin(turn)));
  const across = vec2(along.y.negate(), along.x);
  const up = lift.mul(1.5708);

  const cloth = (at: Node<"vec2">) => {
    const slope = at.y.oneMinus().mul(1.3);
    const ripple = sin(at.x.mul(8).sub(drift.mul(1.9)).sub(slope)).mul(0.085);
    const fine = sin(at.x.mul(15).sub(drift.mul(3.1)).sub(slope.mul(1.7))).mul(0.03);
    const wave = ripple
      .add(fine)
      .mul(at.x)
      .mul(smoothstep(0, 0.35, reach));
    const fold = sin(at.x.mul(7).add(own.x).sub(1).add(at.y.mul(1.6)))
      .mul(0.06)
      .mul(lift.oneMinus())
      .mul(smoothstep(0, 0.15, at.x));
    const flat = along
      .mul(at.x)
      .mul(mix(0.3, 1, sin(up)))
      .add(across.mul(wave.add(fold)));
    const flutter = at.x
      .mul(0.03)
      .mul(reach)
      .mul(sin(at.x.mul(6).sub(drift.mul(1.9))));
    const drop = flutter
      .sub(at.x.mul(cos(up)))
      .mul(size.x)
      .sub(at.y.oneMinus().mul(size.y));
    return vec3(flat.x.mul(size.x), drop, flat.y.mul(size.x));
  };

  const at = uv();
  const here = cloth(at);
  // Three applies instanceMatrix before positionNode. Keep the pole's translation
  // and replace only the scaled plane with the displaced cloth in metres.
  material.positionNode = positionLocal.sub(positionGeometry.mul(vec3(size, 1))).add(here);
  const facing = cross(
    cloth(at.add(vec2(0.02, 0))).sub(here),
    cloth(at.add(vec2(0, 0.02))).sub(here),
  );
  material.normalNode = normalize(varying(transformNormalToView(normalize(facing)))).mul(
    faceDirection,
  );
  const tile = varying(vec2(at.x, at.y.add(own.y).mul(0.5)));
  material.colorNode = texture(map, tile).rgb;
  return material;
}
