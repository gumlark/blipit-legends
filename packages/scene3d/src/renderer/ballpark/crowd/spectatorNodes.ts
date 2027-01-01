import { DoubleSide } from "three";
import {
  abs,
  attribute,
  clamp,
  cos,
  dot,
  float,
  floor,
  fract,
  int,
  ivec2,
  materialColor,
  max,
  min,
  mix,
  mod,
  normalGeometry,
  normalize,
  positionGeometry,
  pow,
  sin,
  smoothstep,
  step,
  texture,
  textureLoad,
  transformNormalToView,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshLambertNodeMaterial, MeshStandardNodeMaterial, type Node } from "three/webgpu";

import { BROADER, BUILD_STEPS, HEFT } from "./builds";
import { type CrowdMaterialOptions, SHIFT_STEPS } from "./shader";

type V = Node<"vec3">;
type F = Node<"float">;

const turn = (v: V, angle: F) => {
  const c = cos(angle),
    s = sin(angle);
  return vec3(c.mul(v.x).add(s.mul(v.z)), v.y, c.mul(v.z).sub(s.mul(v.x)));
};

export function seatNodes() {
  const seat = new MeshStandardNodeMaterial({ roughness: 0.5 });
  const place = attribute("place", "vec4");
  const faded = fract(sin(dot(place.xz, vec2(12.99, 78.23))).mul(43758.5));
  const shade = smoothstep(0.3, 0.95, positionGeometry.y)
    .mul(0.62)
    .add(0.16)
    .mul(faded.mul(0.3).add(0.8));
  const dye = attribute("color", "vec3");
  seat.positionNode = turn(positionGeometry, place.w).add(place.xyz);
  seat.normalNode = normalize(varying(transformNormalToView(turn(normalGeometry, place.w))));
  seat.colorNode = varying(mix(dye, vec3(dot(dye, vec3(0.33))), 0.25).mul(shade)).mul(
    materialColor,
  );
  return seat;
}

// See peopleTexture.ts and shader.ts. No audience decisions or random draws
// belong here: read the exact seat, pose pair, held prop and gaze in this batch.
function unpack(value: F) {
  const bytes = vec3(floor(value.div(65536)), floor(mod(value, 65536).div(256)), mod(value, 256));
  return pow(bytes.div(255), vec3(2.2));
}

export function spectatorNodes({
  library,
  people,
  body,
  level,
  walking,
  rich,
  light,
}: CrowdMaterialOptions) {
  const material = rich
    ? new MeshStandardNodeMaterial({ roughness: 0.85 })
    : new MeshLambertNodeMaterial();
  const person = library.bodies[body]!;
  const rest = attribute("rest", "ivec4").toVec4();
  const skin = attribute("skin", "uvec4").toVec4();
  const pose = attribute("pose", "vec4");
  const gaze = attribute("gaze", "vec4");
  const personData = (k: number) =>
    textureLoad(people, ivec2(vec2(mod(pose.x, 256).mul(3).add(k), floor(pose.x.div(256)))), 0);
  const seat = walking ? attribute("spot", "vec4") : personData(0);
  const tone = personData(1);
  const worn = personData(2);
  const part = mod(rest.w, 32);
  const flag = (x: F, n: number) => step(0.5, abs(x.sub(n))).oneMinus();
  const cap = mod(tone.w, 2);
  const capPart = step(8.5, part).oneMinus();
  const glasses = step(1.5, mod(tone.w, 4));
  const visible = max(
    max(step(15.5, part), capPart.mul(cap)),
    max(flag(part, 9).mul(glasses), flag(part.sub(floor(gaze.z)), 0)),
  );
  const built = floor(tone.w.div(4));
  const girth = mod(built, BUILD_STEPS + 1)
    .mul(2 / BUILD_STEPS)
    .sub(1);
  const belly = floor(built.div(BUILD_STEPS + 1)).div(BUILD_STEPS);
  const heft = attribute("heft", "vec4");
  let p: V = rest.xyz.div(library.header.unitsPerMetre).add(
    heft.xyz
      .mul(girth)
      .add(vec3(0, 0, heft.w.mul(belly)))
      .mul(HEFT),
  );
  if (
    level < 2 &&
    person.levels[level]?.hasAttribute("gape") &&
    person.levels[level]?.hasAttribute("purse")
  ) {
    const spoken = fract(gaze.z).mul(64);
    const gape = floor(spoken).mul(0.7 / 63);
    const purse = max(0, fract(spoken).mul(2).sub(1)).mul(step(1, spoken));
    p = p.add(
      attribute("gape", "vec4")
        .xyz.mul(gape)
        .add(attribute("purse", "vec4").xyz.mul(purse))
        .mul(library.header.gape),
    );
  }
  const headBone = library.header.headBones[1];
  const weight = skin.z.div(255);
  const head = max(
    step(9.5, part).oneMinus(),
    mix(flag(skin.y, headBone), flag(skin.x, headBone), weight),
  );
  const neck = vec3(...person.neck);
  const tilt = (v: V) => {
    const pitch = gaze.y.mul(head);
    const c = cos(pitch),
      s = sin(pitch);
    return turn(
      vec3(v.x, c.mul(v.y).sub(s.mul(v.z)), s.mul(v.y).add(c.mul(v.z))),
      gaze.x.mul(head),
    );
  };
  const shaped = p
    .sub(neck)
    .mul(mix(vec3(1), vec3(worn.w, fract(worn.y.mul(7.7)).mul(0.09).add(0.96), 1), head));
  const at = vec4(tilt(shaped).add(neck), 1);
  const normal = vec4(tilt(normalGeometry), 0);

  // Each pose stores three affine rows per bone. Reuse each interpolated row
  // for a point (w=1) and a normal (w=0), in the vertex shader only.
  const row = (bone: F, index: number) => {
    const fetch = (frame: F) =>
      textureLoad(
        library.matrices,
        ivec2(vec2(bone.mul(3).add(index), frame.add(body * library.poseCount))),
        0,
      );
    return mix(fetch(pose.y), fetch(pose.z), pose.w);
  };
  const blended = (index: number) => {
    const main = row(skin.x, index);
    return level < 2 ? mix(row(skin.y, index), main, weight) : main;
  };
  const x = blended(0),
    y = blended(1),
    z = blended(2);
  const apply = (v: Node<"vec4">) => vec3(dot(v, x), dot(v, y), dot(v, z));
  const local = apply(at);
  const own = fract(worn.y.mul(vec4(17.3, 29.9, 41.7, 53.1))).sub(0.5);
  const above = clamp(local.y.sub(0.78).mul(2.2), 0, 1.2);
  const twist = walking ? float(0) : own.y.mul(0.4).mul(min(above, 1));
  const width = girth.mul(BROADER).add(0.025).add(own.x.mul(0.03)).mul(head.oneMinus()).add(1);
  const lean = walking ? vec3(0) : vec3(own.z.mul(0.1), 0, own.w.add(0.5).mul(0.07)).mul(above);
  const stood = turn(local.mul(vec3(width, 1, 1)), twist)
    .add(lean)
    .mul(worn.z);
  const shift = floor(gaze.w.add(0.25));
  const motion = walking
    ? vec3(0, gaze.w.mul(stood.z).mul(smoothstep(0.1, 0.85, stood.y).oneMinus()), 0)
    : vec3(shift.div(SHIFT_STEPS), gaze.w.sub(shift), 0);
  material.positionNode = turn(stood.add(motion), seat.w).mul(visible).add(seat.xyz);
  material.normalNode = normalize(
    varying(transformNormalToView(turn(apply(normal), seat.w.add(twist)))),
  );

  const photo = texture(library.faces).depth(int(body));
  const cloth = varying(unpack(tone.x));
  const jersey = clamp(
    dot(photo.rgb, vec3(0.3, 0.6, 0.1))
      .add(0.025)
      .div(person.cloth + 0.025),
    0.3,
    1.7,
  );
  const onShirt = varying(flag(part, 17).mul(flag(mod(worn.x, 10), 7).oneMinus()));
  const dressed = mix(photo.rgb, cloth.mul(jersey), onShirt.mul(photo.a));
  const gear = varying(
    mix(vec3(0.52, 0.25, 0.06), unpack(tone.z), capPart).mul(flag(part, 9).mul(0.95).oneMinus()),
  );
  const shade = varying(smoothstep(0.15, 1.15, local.y).mul(0.7).add(0.3));
  material.color.setScalar(light);
  material.colorNode = mix(gear, dressed, varying(step(15.5, part)))
    .mul(shade)
    .mul(materialColor)
    .mul(0.72);
  if (level < 2 && person.strands) {
    material.side = DoubleSide;
    material.opacityNode = mix(1, photo.a, varying(step(17.5, part)));
    material.alphaTest = 0.45;
  }
  return material;
}
