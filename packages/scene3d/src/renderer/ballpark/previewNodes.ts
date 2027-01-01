import {
  type BufferGeometry,
  Color,
  DoubleSide,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Vector4,
} from "three";
import {
  abs,
  atan,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  clamp,
  cross,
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
  modelViewMatrix,
  modelWorldMatrixInverse,
  normalize,
  normalMap,
  normalViewGeometry,
  positionLocal,
  positionView,
  pow,
  sign,
  sin,
  smoothstep,
  step,
  tangentGeometry,
  tangentLocal,
  texture,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";

import { FIRST, RUBBER_DISTANCE } from "../../field/geometry";
import { MOUND_CENTRE_Z, MOUND_RADIUS } from "../../field/ground";
import { BATTERS_BOX, BOX_ROUND } from "../../field/groundCare";
import { FIELD_LOGO } from "../../field/logos";
import { DECAL_RECTS } from "../characters/assemble";
import type { CharacterMaterials } from "../characters/character";
import { DECAL_TILES } from "../characters/decals";
import { JERSEY_GIVE, SHOULDER, SLEEVE_STRIPES, UPPER_ARM } from "../characters/kitMaterial";
import { FIRST_OF_TEAM, MARK_FRAMES, PLACEMENTS, TEAM_TILES } from "../characters/leagueMark";
import type { FieldMaterial } from "./ground";

// The native device can expose just eight vertex buffers. Keep the five
// geometry and skinning streams intact. Interleave the static dyes and bind
// coordinates in one stream, leaving two slots for sheet and mark.
function packClothing(geometry: BufferGeometry) {
  // Hairdresser stores strand direction and signed ribbon side together. Three's skinning
  // rotates the tangent with the same bones as the strand. Share its existing buffer.
  if (geometry.hasAttribute("along")) {
    geometry.setAttribute("tangent", geometry.getAttribute("along"));
    return;
  }
  const fields = ["color", "trim", "rest", "decal"].filter((key) => geometry.hasAttribute(key));
  const width = fields.reduce((n, key) => n + geometry.getAttribute(key).itemSize, 0);
  if (!width) return;
  const count = geometry.getAttribute("position").count;
  const data = new InterleavedBuffer(new Float32Array(count * width), width);
  let offset = 0;
  for (const key of fields) {
    const source = geometry.getAttribute(key);
    const size = source.itemSize;
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < size; k++) {
        data.array[i * width + offset + k] = source.getComponent(i, k);
      }
    }
    geometry.setAttribute(key, new InterleavedBufferAttribute(data, size, offset));
    offset += size;
  }
}

// Read the same sheets as assemble.ts. Keep each actor's face, dye and kit mask,
// including the printed back numbers, cap initials and live laundry state.
export const playerNodes: CharacterMaterials & { hair: () => MeshStandardNodeMaterial } = {
  prepareGeometry: packClothing,
  hair: () => {
    const hair = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.85 });
    // Match Hairdresser's square-root encoding before interpolating across the face.
    const tone = attribute("tone", "vec4");
    hair.colorNode = varying(tone.rgb.mul(tone.rgb));
    // Solid hair has side zero. Only the fine ribbons turn to face the camera.
    const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
    const across = cross(tangentLocal, normalize(eye.sub(positionLocal)));
    const aside = across.div(max(length(across), 0.001));
    const width = attribute("wide", "float");
    const depth = modelViewMatrix.mul(vec4(positionLocal, 1)).z.negate();
    const thin = depth.mul(0.0009).div(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y);
    const offset = max(width, min(thin, width.mul(3))).mul(tangentGeometry.w);
    hair.positionNode = positionLocal.add(aside.mul(offset));
    return hair;
  },
  skin: ({ face, textures, identity }) => {
    const skin = new MeshStandardNodeMaterial({ roughness: 0.68 });
    const sheet = varying(float(attribute("sheet", "uint")));
    const dye = varying(attribute("color", "vec3"));
    const photo = texture(face.color).rgb.mul(identity.tint);
    const arm = texture(textures.arm).rgb.mul(vec3(1.84, 1.67, 1.6));
    const jaw = uv().sub(vec2(0.25, 0.34)).div(vec2(0.5, 0.3));
    const inside = step(abs(jaw.sub(0.5)), vec2(0.5));
    const beard = min(dot(texture(textures.beards, jaw).rgb, vec3(...identity.beard)), 1)
      .mul(inside.x)
      .mul(inside.y)
      .mul(0.92);
    const head = mix(photo.mul(dye), uniform(new Color(identity.drawnBeard)).rgb, beard);
    const limb = step(0.5, sheet);
    // Batting gloves and compression sleeves share the arm mesh. Keep the
    // photographed shading but remove its skin tint where the cloth covers it.
    const covered = varying(attribute("trim", "vec4")).a.mul(limb);
    const cloth = vec3(dot(arm, vec3(0.333)).mul(0.5).add(0.5));
    const bare = arm.mul(dye);
    const bright = smoothstep(0.28, 0.62, dot(bare, vec3(0.333)));
    const flesh = bare.mul(bright.mul(0.2).oneMinus());
    skin.colorNode = mix(head, mix(flesh, cloth.mul(dye), covered), limb);
    skin.roughnessNode = mix(float(0.68), float(0.72), covered);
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
    const bind = attribute("rest", "vec4");
    const rest = varying(bind);
    if (dirt?.give) {
      // Weight the shirt at rest. Three has already posed positionLocal, so the
      // bones cannot rotate the player's displacement a second time.
      const weight = smoothstep(...JERSEY_GIVE.hem, bind.y)
        .mul(smoothstep(...JERSEY_GIVE.chest, bind.y).oneMinus())
        .mul(smoothstep(...JERSEY_GIVE.front, bind.z))
        .mul(smoothstep(...JERSEY_GIVE.side, abs(bind.x)).oneMinus());
      kit.positionNode = positionLocal.add(uniform(dirt.give.value).mul(weight));
    }
    // Negative trim alpha records wear on leather. Only positive values can be metal.
    const wornLeather = pow(gear.r, max(trim.a.negate(), 0).mul(0.45).add(1));
    // The hard shell of a helmet shares the cap sheet, but has a smooth finish.
    const wool = step(0.85, trim.a);
    const side = rest.z.sub(0.045).mul(0.866);
    const half = rest.x.mul(0.5);
    const seam = min(abs(rest.x), min(abs(half.add(side)), abs(half.sub(side))));
    const crown = step(1.765, rest.y).mul(step(rest.z, 0.15));
    const panels = smoothstep(0.0004, 0.0014, seam).oneMinus().mul(crown).mul(0.35);
    const row = rest.z.add(rest.x.mul(rest.x).mul(6)).div(0.0065);
    const stitches = smoothstep(0.34, 0.46, abs(row.fract().sub(0.5)))
      .mul(clamp(fwidth(row).mul(2).oneMinus(), 0, 1))
      .mul(step(0.152, rest.z))
      .mul(0.22);
    const capShade = panels.add(stitches).mul(wool).oneMinus();
    const shade = mix(mix(wornLeather, cloth, fabric), capShade, plain);
    const shirt = fabric.mul(plain.oneMinus());
    const piping = smoothstep(0.001, 0.005, abs(abs(rest.x).sub(0.024)))
      .oneMinus()
      .mul(step(0, rest.z))
      .mul(step(1.5, sheet).oneMinus())
      .mul(trimming[0]);
    let stripes: Node<"float"> = float(0);
    if (trimming[2]) {
      // As in kitMaterial, cut the sleeves separately. Use the angle around the
      // upper arm in the bind pose so stripes run from shoulder to cuff on both arms.
      const thread = uv().x.mul(90);
      const thin = fwidth(thread);
      const arm = vec3(UPPER_ARM);
      const relative = vec3(abs(rest.x), rest.yz).sub(vec3(SHOULDER));
      const radial = relative.sub(arm.mul(dot(relative, arm)));
      const angle = atan(radial.z, dot(radial.xy, vec2(arm.y.negate(), arm.x)));
      const sleeve = step(1.5, sheet)
        .oneMinus()
        .mul(step(0.205, abs(rest.x).add(rest.y.sub(1.35).mul(0.15))));
      const pin = sleeve.greaterThan(0).select(angle.mul(SLEEVE_STRIPES), thread);
      stripes = smoothstep(0.035, max(thin, 0.02).add(0.035), abs(pin.fract().sub(0.5)))
        .oneMinus()
        .mul(clamp(max(thin, 0.0001).reciprocal().mul(0.25), 0, 1))
        .mul(trimming[2]);
    }
    const edge = max(gear.g.mul(fabric.oneMinus()), max(piping, stripes).mul(shirt));
    let color = mix(dye, trim.rgb, edge).mul(shade);
    const decal = varying(attribute("decal", "vec3"));
    const onChest = step(abs(decal.z.sub(1)), 0.02);
    const shown = team ? uniform(team.shown.value) : vec3(0);
    if (decals) {
      const [back, chest, cap] = DECAL_RECTS.map(([x, y, w, h]) => vec4(x, y, w, h));
      const hat = step(1.5, decal.z);
      const tile = mix(mix(back, chest, step(0.5, decal.z)), cap, hat);
      const at = tile.xy.add(vec2(decal.x.add(0.5), decal.y.negate().add(0.5)).mul(tile.zw));
      const print = texture(decals.map, vec2(at.x, at.y.oneMinus())).rg;
      const ink = decals.inks.map((c) => uniform(c).rgb);
      const twill = mix(
        mix(ink[0], ink[2], hat),
        mix(ink[1], ink[3], hat),
        clamp(print.r.div(max(print.g, 0.01)), 0, 1),
      );
      const inside = step(abs(decal.xy), vec2(0.5));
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
    const depth = uniformArray<"float">(
      PLACEMENTS.map((p) => p.depth),
      "float",
    ).element(slot);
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
    const cover = within.x
      .mul(within.y)
      .mul(solid)
      .mul(outside)
      .mul(step(depth, patch.z))
      .mul(mix(1, drawn, isTeam))
      .mul(badge.a);
    color = mix(color, badge.rgb, cover);
    if (team) {
      const [x, y, w, h] = DECAL_TILES.chest.covers;
      const chest = uniform(team.chest.value);
      const on = decal.xy.mul(vec2(w, h)).add(vec2(x, y)).sub(chest.xy).div(max(0.001, chest.z));
      const [left, top, width, height] = TEAM_TILES.chest;
      const sample = on
        .add(0.5)
        .mul(vec2(width, height))
        .add(vec2(left, 1 - top - height));
      const crest = texture(team.map.value, sample);
      const inside = step(abs(on), vec2(0.5));
      color = mix(
        color,
        crest.rgb,
        crest.a.mul(shown.z).mul(onChest).mul(outside).mul(inside.x).mul(inside.y),
      );
    }
    const amount = dirt ? uniform(dirt.amount.value) : vec3(0);
    const worn = smoothstep(0, 0.4, amount.x).mul(smoothstep(0.08, 0.6, rest.y).oneMinus());
    const hip = smoothstep(0, 0.75, amount.y).mul(
      smoothstep(0.05, 0.28, abs(rest.y.sub(0.88))).oneMinus(),
    );
    const chest = smoothstep(0, 0.75, amount.z)
      .mul(smoothstep(0.08, 0.36, abs(rest.y.sub(1.09))).oneMinus())
      .mul(step(0.02, rest.z));
    kit.colorNode = mix(
      color,
      vec3(0.3, 0.15, 0.078),
      max(worn, max(hip, chest)).mul(0.48).mul(shirt),
    );
    // The plain sheet carries roughness in trim.a, including glossy helmets.
    const sewn = step(mark.sub(isTeam.mul(FIRST_OF_TEAM)), 2.5);
    const rough = mix(mix(gear.b, 0.92, fabric), trim.a, plain);
    kit.roughnessNode = mix(rough, mix(0.35, 0.76, sewn), cover);
    kit.metalnessNode = max(trim.a, 0).mul(fabric.oneMinus());
    const relief = mix(texture(textures.kitNormal).rgb, texture(textures.clothNormal).rgb, fabric);
    kit.normalNode = normalMap(mix(relief, vec3(0.5, 0.5, 1), plain));
    return kit;
  },
};

/** Distance along the stencil, matching roundBox in field/groundCare and groundShader.
 * The first-base crew starts toward the pitcher, the third-base crew toward the catcher. */
export function chalkedBox(p: Node<"vec2">, boxes: Node<"vec3">) {
  const [wide, long] = BATTERS_BOX.half;
  const half = vec2(wide, long);
  const first = p.x.greaterThan(0);
  const z = p.y.add(8.5 * 0.0254);
  const local = vec2(abs(p.x).sub(BATTERS_BOX.at[0]), first.select(z.negate(), z));
  const q = clamp(local, half.negate(), half);
  const left = half.sub(abs(q));
  const end = q.y.greaterThan(0).select(q.x.negate().add(wide + long), q.x.add(3 * (wide + long)));
  const outside = q.y.lessThan(0).select(q.y.add(BOX_ROUND), q.y);
  const side = q.x.lessThan(0).select(q.y.negate().add(2 * (wide + long)), outside);
  const metres = left.x.greaterThan(left.y).select(end, side);
  return step(metres, first.select(boxes.x, boxes.y));
}

// Subset of groundShader's signed distances in metres. Keep the chalk, bags,
// foul lines and dirt fixed in field space through zooms and camera cuts.
export const fieldNodes: FieldMaterial = (
  detail,
  { grass, clay, logos },
  wall,
  { mowing },
  { bumps, bullpen, care, wetness, worn },
) => {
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
  const px = max(length(fwidth(p)).mul(0.7), 0.004);
  const near = texture(detail, p.mul(0.42));
  const mid = texture(detail, p.mul(0.083).add(0.31));
  const wide = texture(detail, p.mul(0.011).add(0.17));
  const ragged = near.g
    .sub(0.5)
    .mul(0.16)
    .add(mid.b.sub(0.5).mul(0.22))
    .add(near.r.sub(0.4).mul(0.1));
  const inner = max(square, corners.negate().add(13 * ft)).add(ragged.mul(0.6));
  const arc = length(p.add(vec2(0, RUBBER_DISTANCE)))
    .sub(95 * ft)
    .add(ragged);
  const outer = max(arc, min(a, b).negate().sub(2.3).add(ragged.mul(0.5)));
  const cut = max(max(outer, inner.negate()), max(a, b).negate().add(21));
  const lane = (x: Node<"float">, y: Node<"float">) =>
    max(max(abs(y).sub(3.2 * ft), x.sub(21.15)), x.negate());
  const lanes = min(lane(a, b), lane(b, a)).add(ragged.mul(0.4));
  const home = length(p)
    .sub(13 * ft)
    .add(ragged.mul(0.6));
  const mound = length(p.sub(vec2(0, MOUND_CENTRE_Z)))
    .sub(MOUND_RADIUS)
    .add(ragged.mul(0.4));
  const distance = bullpen
    ? varying(attribute("dirt", "float")).add(ragged.mul(0.5))
    : min(min(home, mound), min(lanes, cut));
  const edgeSoftness = min(px, 0.05).add(0.03);
  const earth = smoothstep(edgeSoftness.negate(), edgeSoftness, distance).oneMinus();

  // A pass of the mower reflects the sky most when seen along the cut.
  const view = normalize(cameraPosition.xz.sub(p).add(0.0001));
  const soft = px.add(0.05);
  const sway = mid.b.sub(0.5).mul(0.14).add(near.b.sub(0.5).mul(0.1));
  const stripe = (x: Node<"float">, width = 4.6) => {
    const band = abs(
      x
        .div(width * 2)
        .fract()
        .sub(0.5),
    )
      .mul(width * 2)
      .sub(width * 0.5);
    return smoothstep(soft.negate(), soft, band).mul(2).sub(1);
  };
  let outfield = stripe(p.x.add(sway)).mul(view.y);
  if (mowing === "checker") {
    outfield = outfield.add(stripe(p.y.add(sway)).mul(abs(view.x).mul(0.55).add(0.45))).mul(0.8);
  } else if (mowing === "diamond") {
    outfield = stripe(b.add(sway))
      .mul(view.x.sub(view.y))
      .sub(stripe(a.add(sway)).mul(view.x.add(view.y)))
      .mul(Math.SQRT1_2);
  }
  const short = stripe(p.x.add(sway.mul(0.7)), 1.9).mul(view.y);
  const lie = mix(short, outfield, smoothstep(-0.05, 0.05, inner));
  const turn = (c: number, s: number) =>
    vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)));
  const blades = texture(grass, turn(0.8, 0.6).mul(0.62)).rgb.mul(4);
  const tufts = texture(grass, turn(0.28, -0.96).mul(0.115)).rgb.mul(4);
  const lush = near.g
    .sub(0.5)
    .mul(0.2)
    .add(mid.g.sub(0.5).mul(0.16))
    .add(wide.b.sub(0.5).mul(0.16));
  const dry = smoothstep(0.6, 0.82, mid.b.mul(0.55).add(near.b.mul(0.5)))
    .mul(0.22)
    .add(
      smoothstep(0, 0.7, distance.add(near.g.sub(0.5).mul(0.7)))
        .oneMinus()
        .mul(0.4),
    );
  const rain = uniform(0).onRenderUpdate(() => wetness.value);
  const soaked = clamp(rain.pow(0.6).mul(mid.b.mul(0.5).add(0.74)), 0, 1).mul(step(0.001, rain));
  const turf = vec3(0.04, 0.084, 0.013)
    .mul(mix(vec3(1), blades, 0.85))
    .mul(mix(vec3(1), tufts, 0.4))
    .mul(vec3(0.33, 0.27, 0.36).mul(lie).add(1))
    .mul(lush.add(1))
    .mul(mix(vec3(1), vec3(1.75, 1.28, 0.95), dry))
    .mul(mix(vec3(1), vec3(0.72, 0.78, 0.7), soaked));
  const grit = texture(clay, turn(0.6, 0.8).mul(0.55)).rgb.mul(4);
  // Match the drag mat's grooves and the crew's watering on the same field coordinates as GL.
  const sweep = p.add(vec2(0, RUBBER_DISTANCE));
  const swept = length(sweep).add(mid.b.sub(0.5).mul(0.35));
  const angle = atan(sweep.x, sweep.y);
  const drag = texture(detail, vec2(swept.mul(0.9), angle.mul(0.8))).g;
  const trails = texture(detail, vec2(swept.mul(0.16), angle.mul(0.06))).g;
  const groove = sin(swept.mul(62).add(near.b.mul(5))).mul(clamp(px.mul(14).oneMinus(), 0, 1));
  const water = uniform(care.careWater.value);
  const marks = bullpen ? float(1) : uniform(care.careWorn.value).x;
  const watered = bullpen
    ? float(0)
    : mix(
        water.x,
        water.y,
        smoothstep(0.95, 1.1, atan(sweep.y.negate(), abs(sweep.x)).add(mid.b.sub(0.5).mul(0.2))),
      );
  const damp = max(
    soaked,
    watered.mul(
      smoothstep(0, 0.5, watered.add(mid.g.sub(0.5).mul(0.5)).add(near.g.sub(0.5).mul(0.2))),
    ),
  );
  const soil = mix(vec3(0.128, 0.064, 0.034), vec3(0.212, 0.118, 0.067), near.g)
    .mul(mid.g.mul(0.14).add(0.93))
    .mul(grit)
    .mul(
      mix(
        vec3(0.82, 0.79, 0.77),
        vec3(1),
        smoothstep(0.3, 0.62, mid.b.mul(0.35).add(wide.b.mul(0.65))),
      ),
    )
    .mul(drag.mul(0.26).add(trails.mul(0.14)).add(groove.mul(0.07)).add(0.8))
    .mul(mix(vec3(1), texture(clay, p.mul(0.09)).rgb.mul(4), 0.22))
    .mul(marks.mul(0.12).add(0.88))
    .mul(mix(vec3(1), vec3(0.58, 0.54, 0.52), damp));
  const frame = uniform(wall.frame);
  const fence = bullpen ? float(9) : texture(wall.texture, p.sub(frame.xy).mul(frame.zw)).r;
  const track = smoothstep(4.52, 4.68, fence.add(ragged.mul(0.7))).oneMinus();
  const bare = max(earth, track);
  field.roughnessNode = mix(0.93, 0.97, bare);
  if (bumps) {
    const blade = dot(blades, vec3(0.3, 0.6, 0.1)).mul(0.4);
    const bump = mix(
      min(blade, 0.8).mul(0.8),
      min(grit.g, 1.6).mul(0.16).add(near.g.mul(0.3)),
      bare,
    );
    const sx = dFdx(positionView);
    const sy = dFdy(positionView);
    const normal = normalViewGeometry;
    const r1 = cross(sy, normal);
    const r2 = cross(normal, sx);
    const det = dot(sx, r1);
    const fade = smoothstep(0.004, 0.03, length(fwidth(p))).oneMinus();
    const slope = r1
      .mul(dFdx(bump))
      .add(r2.mul(dFdy(bump)))
      .mul(sign(det))
      .mul(0.012)
      .mul(fade);
    field.normalNode = normalize(normal.mul(abs(det)).sub(slope));
  }
  if (bullpen) {
    field.colorNode = mix(turf, soil, earth);
    return field;
  }
  const side = sign(p.x);
  const local = vec2(
    side.mul(max(a, b).sub(FIELD_LOGO.along)),
    min(a, b).add(FIELD_LOGO.outside),
  ).div(FIELD_LOGO.size);
  const logo = texture(logos, local.add(vec2(side.mul(0.5).add(1), 0.5)).mul(vec2(0.5, 1)));
  const inside = step(abs(local), vec2(0.5));
  const marked = mix(turf, logo.rgb.mul(0.72), inside.x.mul(inside.y).mul(logo.a).mul(0.8));
  const cinder = mix(vec3(0.11, 0.049, 0.027), vec3(0.185, 0.086, 0.047), near.g).mul(grit);
  const base = mix(mix(marked, cinder, track), soil, earth)
    .mul(
      earth
        .mul(0.32)
        .mul(smoothstep(edgeSoftness.negate().sub(0.22), 0, distance))
        .oneMinus(),
    )
    .mul(smoothstep(0, 1.6, fence).mul(0.55).add(0.45));
  // Soften each chalk edge by its projected width, including oblique camera angles.
  const pixel = (d: Node<"float">) => clamp(fwidth(d).mul(0.6), 0.002, 0.6);
  const band = (d: Node<"float">, half: number, w: Node<"float">) =>
    smoothstep(w.negate().add(half), w.add(half), abs(d)).oneMinus();
  const wa = pixel(a),
    wb = pixel(b),
    wx = pixel(p.x),
    wy = pixel(p.y);
  const foul = max(
    band(b.sub(0.051), 0.051, wb).mul(step(0, a)),
    band(a.sub(0.051), 0.051, wa).mul(step(0, b)),
  )
    .mul(step(1.45, length(p)))
    .mul(step(0.3, fence))
    .mul(max(step(water.z, length(p)), step(path, max(a, b))));
  const box = abs(vec2(abs(p.x).sub(38.5 * 0.0254), p.y.add(8.5 * 0.0254))).sub(
    vec2(2 * ft, 3 * ft),
  );
  const boxes = uniform(care.careBoxes.value);
  const boxLine = max(
    band(box.x.add(0.051), 0.051, wx).mul(smoothstep(wy.negate(), wy, box.y).oneMinus()),
    band(box.y.add(0.051), 0.051, wy).mul(smoothstep(wx.negate(), wx, box.x).oneMinus()),
  ).mul(chalkedBox(p, boxes));
  const catcher = max(
    band(abs(p.x).sub(21.5 * 0.0254), 0.04, wx)
      .mul(step(0.75, p.y))
      .mul(step(p.y, 2.5)),
    band(p.y.sub(2.5), 0.04, wy).mul(step(abs(p.x), 23 * 0.0254)),
  );
  const laneLine = band(b.add(3 * ft), 0.045, wb)
    .mul(step(path * 0.5, a))
    .mul(step(a, path))
    .mul(step(boxes.z, a));
  const along = max(a, b),
    across = min(a, b).negate(),
    width = max(wa, wb);
  const coach = max(
    band(across.sub(4.6), 0.045, width).mul(step(18.6, along)).mul(step(along, 24.7)),
    band(along.sub(18.6), 0.045, width)
      .add(band(along.sub(24.7), 0.045, width))
      .mul(step(4.6, across))
      .mul(step(across, 6.4)),
  );
  const thin = texture(detail, p.mul(0.9).add(0.11)).g;
  const area = uniform(worn.uniforms.wearArea.value);
  const seen = vec2(a, b).sub(area.xy).mul(area.zw);
  const wear = texture(worn.uniforms.wearMap.value, seen)
    .rg.mul(step(abs(seen.x.sub(0.5)), 0.5))
    .mul(step(abs(seen.y.sub(0.5)), 0.5));
  const chalk = max(coach, max(catcher, max(foul, max(boxLine, laneLine))))
    .mul(clamp(near.g.mul(0.75).add(thin.sub(0.5).mul(0.5)).add(0.55), 0, 1))
    .mul(wear.r.mul(0.96).oneMinus());
  const lime = vec3(0.68, 0.67, 0.64).mul(near.g.mul(0.2).add(thin.sub(0.5).mul(0.2)).add(0.84));
  field.colorNode = mix(
    base.mul(earth.mul(wear.g).mul(0.42).oneMinus()),
    lime,
    clamp(chalk, 0, 0.94),
  );
  return field;
};
