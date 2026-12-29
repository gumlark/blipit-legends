import {
  type BufferGeometry,
  Color,
  DoubleSide,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  type Texture,
  Vector4,
} from "three";
import {
  abs,
  attribute,
  clamp,
  dFdx,
  dFdy,
  dot,
  faceDirection,
  float,
  fwidth,
  int,
  length,
  max,
  min,
  mix,
  normalMap,
  positionLocal,
  sign,
  smoothstep,
  step,
  texture,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";

import { FIRST, RUBBER_DISTANCE } from "../../field/geometry";
import { MOUND_CENTRE_Z, MOUND_RADIUS } from "../../field/ground";
import { FIELD_LOGO } from "../../field/logos";
import { DECAL_RECTS } from "../characters/assemble";
import type { CharacterMaterials } from "../characters/character";
import { DECAL_TILES } from "../characters/decals";
import { FIRST_OF_TEAM, MARK_FRAMES, PLACEMENTS, TEAM_TILES } from "../characters/leagueMark";
import type { GroundPictures } from "./ground";

// The native device can expose just eight vertex buffers. Keep the five
// geometry and skinning streams intact. Interleave the static dyes and bind
// coordinates in one stream, leaving two slots for sheet and mark.
function packClothing(geometry: BufferGeometry) {
  const fields = ["color", "trim", "rest", "decal"].filter((key) => geometry.hasAttribute(key));
  const width = fields.reduce((n, key) => n + geometry.getAttribute(key).itemSize, 0);
  const count = geometry.getAttribute("position").count;
  const data = new InterleavedBuffer(new Float32Array(count * width), width);
  let offset = 0;
  for (const key of fields) {
    const source = geometry.getAttribute(key);
    const size = source.itemSize;
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < size; k++) {
        data.array[i * width + offset + k] = source.array[i * size + k];
      }
    }
    geometry.setAttribute(key, new InterleavedBufferAttribute(data, size, offset));
    offset += size;
  }
}

// Read the same sheets as assemble.ts. Keep each actor's face, dye and kit mask,
// including the printed back numbers, cap initials and live laundry state.
export const playerNodes: CharacterMaterials = {
  prepareGeometry: packClothing,
  skin: ({ face, textures, identity }) => {
    const skin = new MeshStandardNodeMaterial({ roughness: 0.68 });
    const sheet = varying(float(attribute("sheet", "uint")));
    const dye = varying(attribute("color", "vec3"));
    const photo = texture(face.color).rgb.mul(identity.tint);
    const arm = texture(textures.arm).rgb.mul(2);
    const jaw = uv().sub(vec2(0.25,0.34)).div(vec2(0.5,0.3));
    const inside = step(abs(jaw.sub(0.5)),vec2(0.5));
    const beard = min(dot(texture(textures.beards,jaw).rgb,vec3(...identity.beard)),1)
      .mul(inside.x).mul(inside.y).mul(0.92);
    const head = mix(photo.mul(dye),uniform(new Color(identity.hair)).rgb,beard);
    const limb = step(0.5, sheet);
    skin.colorNode = mix(head, arm.mul(dye), limb);
    skin.normalNode = normalMap(
      mix(texture(face.normal).rgb, texture(textures.armNormal).rgb, limb),
      vec2(0.9),
    );
    return skin;
  },
  kit: (textures, decals, trimming, dirt, marks = MARK_FRAMES, team) => {
    const kit = new MeshStandardNodeMaterial({ side: DoubleSide });
    const sheet = varying(float(attribute("sheet", "uint")));
    const dye = varying(attribute("color", "vec3"));
    const trim = varying(attribute("trim", "vec4"));
    const gear = texture(textures.kitMask).rgb;
    const cloth = texture(textures.cloth).r.mul(1.05);
    const fabric = step(0.5, sheet);
    const plain = step(2.5, sheet);
    const shade = mix(mix(gear.r, cloth, fabric), 1, plain);
    const rest = varying(attribute("rest","vec4"));
    const shirt = fabric.mul(plain.oneMinus());
    const piping = smoothstep(0.001,0.005,abs(abs(rest.x).sub(0.024))).oneMinus()
      .mul(step(0,rest.z)).mul(step(1.5,sheet).oneMinus()).mul(trimming[0]);
    const thread = uv().x.mul(90);
    const stripes = smoothstep(0.035,fwidth(thread).add(0.055),abs(thread.fract().sub(0.5))).oneMinus()
      .mul(clamp(max(fwidth(thread),0.001).reciprocal().mul(0.25),0,1)).mul(trimming[2]);
    const edge = max(gear.g.mul(fabric.oneMinus()), max(piping,stripes).mul(shirt));
    let color = mix(dye,trim.rgb,edge).mul(shade);
    const decal = varying(attribute("decal", "vec3"));
    const onChest = step(abs(decal.z.sub(1)), 0.02);
    const shown = team ? uniform(team.shown.value) : vec3(0);
    if (decals) {
      const [back,chest,cap] = DECAL_RECTS.map(([x,y,w,h]) => vec4(x,y,w,h));
      const hat = step(1.5,decal.z);
      const tile = mix(mix(back,chest,step(0.5,decal.z)),cap,hat);
      const at = tile.xy.add(vec2(decal.x.add(0.5),decal.y.negate().add(0.5)).mul(tile.zw));
      const print = texture(decals.map,vec2(at.x,at.y.oneMinus())).rg;
      const ink = decals.inks.map((c) => uniform(c).rgb);
      const twill = mix(mix(ink[0],ink[2],hat),mix(ink[1],ink[3],hat),clamp(print.r.div(max(print.g,0.01)),0,1));
      const inside = step(abs(decal.xy),vec2(0.5));
      const embroidered = shown.y.mul(hat).add(shown.z.mul(onChest));
      color = mix(color, twill, inside.x.mul(inside.y).mul(print.g).mul(embroidered.oneMinus()));
    }

    // Use the shared fitted sleeve and hat frames. Different triangles use
    // different tiles, so derivatives follow the cloth underneath the patch.
    const mark = varying(float(attribute("mark", "uint")));
    const slot = int(clamp(mark.sub(0.5), 0, PLACEMENTS.length - 1));
    const frame = uniformArray<"mat4">([...marks], "mat4").element(slot);
    const rect = uniformArray<"vec4">(
      PLACEMENTS.map(({ at }) => new Vector4(...at)),
      "vec4",
    ).element(slot);
    const depth = uniformArray<"float">(PLACEMENTS.map((p) => p.depth), "float").element(slot);
    const patch = frame.mul(vec4(rest.xyz, 1));
    const tile = rect.xy.add(vec2(patch.x.add(0.5), patch.y.negate().add(0.5)).mul(rect.zw));
    const from = vec2(tile.x, tile.y.oneMinus());
    const dx = frame.mul(vec4(dFdx(rest.xyz), 0)).xy.mul(rect.zw);
    const dy = frame.mul(vec4(dFdy(rest.xyz), 0)).xy.mul(rect.zw);
    const league = texture(textures.leagueMark, from).grad(dx, dy);
    const club = team ? texture(team.map.value, from).grad(dx, dy) : league;
    const isTeam = step(FIRST_OF_TEAM + 0.5, mark);
    const drawn = mix(shown.x, shown.y, step(FIRST_OF_TEAM + 1.5, mark));
    const badge = mix(league, club, isTeam);
    const within = step(abs(patch.xy), vec2(0.5));
    const outside = step(0, faceDirection);
    const solid = step(abs(mark.sub(float(slot).add(1))), 0.02);
    const cover = within.x.mul(within.y).mul(solid).mul(outside).mul(step(depth, patch.z))
      .mul(mix(1, drawn, isTeam)).mul(badge.a);
    color = mix(color, badge.rgb, cover);
    if (team) {
      const [x, y, w, h] = DECAL_TILES.chest.covers;
      const chest = uniform(team.chest.value);
      const on = decal.xy.mul(vec2(w, h)).add(vec2(x, y)).sub(chest.xy).div(max(0.001, chest.z));
      const [left, top, width, height] = TEAM_TILES.chest;
      const sample = on.add(0.5).mul(vec2(width, height)).add(vec2(left, 1 - top - height));
      const crest = texture(team.map.value, sample);
      const inside = step(abs(on), vec2(0.5));
      color = mix(color, crest.rgb, crest.a.mul(shown.z).mul(onChest).mul(outside).mul(inside.x).mul(inside.y));
    }
    const amount = uniform(dirt.amount.value);
    const worn = smoothstep(0,0.4,amount.x).mul(smoothstep(0.08,0.6,rest.y).oneMinus());
    const hip = smoothstep(0,0.75,amount.y).mul(smoothstep(0.05,0.28,abs(rest.y.sub(0.88))).oneMinus());
    const chest = smoothstep(0,0.75,amount.z).mul(smoothstep(0.08,0.36,abs(rest.y.sub(1.09))).oneMinus()).mul(step(0.02,rest.z));
    kit.colorNode = mix(color,vec3(0.3,0.15,0.078),max(worn,max(hip,chest)).mul(0.48).mul(shirt));
    // The plain sheet carries roughness in trim.a, including glossy helmets.
    const sewn = step(mark.sub(isTeam.mul(FIRST_OF_TEAM)), 2.5);
    const rough = mix(mix(gear.b, 0.92, fabric), trim.a, plain);
    kit.roughnessNode = mix(rough, mix(0.35, 0.76, sewn), cover);
    kit.metalnessNode = trim.a.mul(fabric.oneMinus());
    const relief = mix(texture(textures.kitNormal).rgb, texture(textures.clothNormal).rgb, fabric);
    kit.normalNode = normalMap(mix(relief, vec3(0.5, 0.5, 1), plain));
    return kit;
  },
};

// Subset of groundShader's signed distances in metres. Keep the chalk, bags,
// foul lines and dirt fixed in field space through zooms and camera cuts.
export function fieldNodes({grass,clay,logos}: GroundPictures, wall: { texture: Texture; frame: Vector4 }, bullpen: boolean) {
  const field = new MeshStandardNodeMaterial({ roughness: 1 });
  const p = positionLocal.xz;
  const a = p.x.sub(p.y).mul(Math.SQRT1_2);
  const b = p.x.negate().sub(p.y).mul(Math.SQRT1_2);
  const ft = 0.3048;
  const path = Math.hypot(...FIRST);
  const square = max(min(a, b).negate(), max(a, b).sub(path)).add(3 * ft);
  const corners = min(
    min(length(vec2(a.sub(path), b)), length(vec2(a, b.sub(path)))),
    length(vec2(a, b).sub(path)),
  );
  const inner = max(square, corners.negate().add(13 * ft));
  const arc = length(p.add(vec2(0, RUBBER_DISTANCE))).sub(95 * ft);
  const outer = max(arc, min(a, b).negate().sub(2.3));
  const cut = max(max(outer, inner.negate()), max(a, b).negate().add(21));
  const lane = max(max(abs(min(a, b)).sub(3.2 * ft), max(a, b).sub(21)), max(a, b).negate());
  const home = length(p).sub(13 * ft);
  const mound = length(p.sub(vec2(0, MOUND_CENTRE_Z))).sub(MOUND_RADIUS);
  const distance = bullpen
    ? varying(attribute("dirt", "float"))
    : min(min(home, mound), min(lane, cut));
  const earth = smoothstep(-0.04, 0.04, distance).oneMinus();
  const turf = texture(grass, p.mul(0.62)).rgb.mul(vec3(0.16, 0.336, 0.052));
  const soil = texture(clay, p.mul(0.55)).rgb.mul(vec3(0.68, 0.364, 0.2));
  if (bullpen) {
    field.colorNode = mix(turf,soil,earth);
    return field;
  }
  const side = sign(p.x);
  const local = vec2(side.mul(max(a,b).sub(FIELD_LOGO.along)),min(a,b).add(FIELD_LOGO.outside)).div(FIELD_LOGO.size);
  const logo = texture(logos,local.add(vec2(side.mul(0.5).add(1),0.5)).mul(vec2(0.5,1)));
  const inside = step(abs(local),vec2(0.5));
  const marked = mix(turf,logo.rgb.mul(0.72),inside.x.mul(inside.y).mul(logo.a).mul(0.8));
  const frame = uniform(wall.frame);
  const fence = texture(wall.texture,p.sub(frame.xy).mul(frame.zw)).r;
  const track = smoothstep(4.52,4.68,fence).oneMinus();
  const base = mix(marked,soil,max(earth,track));
  const edge = min(a, b);
  const width = max(0.005, fwidth(edge).mul(0.5));
  const band = smoothstep(width.negate(), width, abs(edge.sub(0.051)).sub(0.051)).oneMinus();
  const foul = step(1.45, length(p)).mul(step(0.3,fence))
    .mul(band)
    .mul(min(width.reciprocal().mul(0.051), 1));
  const box = abs(vec2(abs(p.x).sub(38.5*0.0254),p.y.add(8.5*0.0254))).sub(vec2(2*ft,3*ft));
  const boxLine = smoothstep(0.04,0.06,abs(max(box.x,box.y).add(0.051))).oneMinus();
  const laneLine = smoothstep(0.035,0.055,abs(b.add(3*ft))).oneMinus().mul(step(path*0.5,a)).mul(step(a,path));
  const chalk = max(foul,max(boxLine,laneLine));
  field.colorNode = mix(base,vec3(0.8,0.79,0.76),chalk);
  return field;
}
