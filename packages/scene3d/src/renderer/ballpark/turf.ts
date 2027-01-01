import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  InstancedBufferGeometry,
  type IUniform,
  Mesh,
  MeshStandardMaterial,
  type PerspectiveCamera,
  Vector2,
  Vector3,
  Vector4,
} from "three";

import { BALL_AROUND, BALL_LIGHT, nearBall } from "../ballShade";
import type { QualityLevel } from "../types";
import { TURF_FLOOR } from "./groundShader";
import { grassTrail, TREAD_PRESS } from "./trail";
import { rowsInView } from "./turfView";
import { pick } from "./variety";

/** How the lawn is kept: metres high and wide, how far blades lean, and how many there are. */
export interface TurfLook {
  high: number;
  wide: number;
  lean: number;
  /** To a tuft, and tufts to each level. */
  blades: number;
  tufts: number;
  /** Whether the finest blades bend. It takes three times the triangles. */
  bends: boolean;
}

/** The lawn for each picture setting: fewer and wider blades where the picture has to be cheap. */
export const LAWNS: Record<QualityLevel, TurfLook> = {
  low: { high: 0.024, wide: 0.0072, lean: 1.5, blades: 8, tufts: 4500, bends: false },
  medium: { high: 0.028, wide: 0.0046, lean: 1.5, blades: 10, tufts: 7000, bends: true },
  high: { high: 0.028, wide: 0.0036, lean: 1.5, blades: 11, tufts: 12000, bends: true },
  ultra: { high: 0.028, wide: 0.0034, lean: 1.5, blades: 13, tufts: 16000, bends: true },
};

/** How many sizes of blades there are, each for ground that looks half as large as the one before. */
export const LEVELS = 4;
/** Metres to a side of a square of the finest level that all of its tufts would fill. */
const FINEST = 3;
/** How much wider and shorter the blades of each next level are. */
const WIDER = 1.6;
const SHORTER = 0.9;
/** How many more tufts the coarser levels have for their size, so that they look as thick. */
const THICKER = 2.6;
/** Metres to a dot of the picture up to which the finest level is used. */
export const DOT = 0.0011;
/** Metres that the blades of a tuft lie apart: farther than tufts do, or there would be clumps. */
const SPREAD = 0.11;
const SEED = 77;

/** Corners of a blade: how far up, and to which side. Far off, one triangle is enough. */
const STRAIGHT = [[0, -1], [0, 1], [1, 0]]; // prettier-ignore
const BENT = [[0, -1], [0, 1], [0.55, -0.9], [0.55, 0.9], [1, 0]]; // prettier-ignore

const tuftGeometry = (blades: number, bends: boolean): BufferGeometry => {
  const along: number[] = [];
  const foot: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < blades; i++) {
    const out = Math.sqrt(pick(SEED, i)) * SPREAD;
    const a = pick(SEED, i, 1) * Math.PI * 2;
    const own = [Math.cos(a) * out, Math.sin(a) * out, pick(SEED, i, 2) * 6.28, pick(SEED, i, 3)];
    const k = along.length / 2;
    // Up the blade, and to either side of it.
    const corners = bends ? BENT : STRAIGHT;
    for (const corner of corners) {
      along.push(...corner);
      foot.push(...own);
    }
    if (bends) index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4);
    else index.push(k, k + 1, k + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(along.length * 1.5), 3));
  // Blades are lit as the ground is; without this three.js would light each of their flat sides.
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(along.length * 1.5), 3));
  geometry.setAttribute("along", new BufferAttribute(new Float32Array(along), 2));
  geometry.setAttribute("foot", new BufferAttribute(new Float32Array(foot), 4));
  geometry.setIndex(index);
  return geometry;
};

/** A random number or four for every cell of the park, the same in every picture. */
export const TURF_DICE = /* glsl */ `
/** Every cell of the park has its own tuft. */
vec4 turfDice(ivec2 at) {
  uvec4 h = uvec4(at.x, at.y, turfFor.x, 7) * uvec4(0x9e3779b1u, 0x85ebca6bu, 0xc2b2ae35u, 0x27d4eb2fu);
  uint k = h.x ^ (h.y >> 3) ^ h.y ^ h.z ^ h.w;
  vec4 dice;
  for (int i = 0; i < 4; i++) {
    k = (k ^ (k >> 15)) * 0x2c1b3c6du;
    k = (k ^ (k >> 12)) * 0x297a2d39u;
    k ^= k >> 15;
    dice[i] = float(k >> 8) / 16777216.0;
  }
  return dice;
}
${TREAD_PRESS}`;

const DECLARATIONS = /* glsl */ `
attribute vec2 along;
attribute vec4 foot;
uniform vec4 heldBall;
uniform float ballRests;
// The rows of cells in the picture; see TurfRows. First row, step, cells to a row, and which way they run.
uniform ivec4 turfRows;
// Where the first row begins, metres sideways for each metre on, metres to a cell, and how many between are left.
uniform vec4 turfCells;
// Metres to a dot up to which the level is for, as a share of the finest level's, and the finer one's.
uniform vec2 turfFor;
// Metres to a dot for each metre from the camera.
uniform float turfDot;
// How much wider and shorter this level's blades are.
uniform vec2 turfSize;
// Metres high and wide, and how far they lean.
uniform vec3 turfLook;
varying vec3 vTurf;
varying vec2 vBlade;
${TURF_FLOOR}
/** How much of the lawn a level covers where one dot is this large. */
float turfCover(float dots, float upTo) { return 1.0 - smoothstep(0.6, 1.0, dots / upTo); }
${TURF_DICE}`;

const PLACE = /* glsl */ `
int nth = gl_InstanceID / turfRows.z;
int row = turfRows.x + nth * turfRows.y;
float on = float(nth * turfRows.y) * turfCells.z;
int col = int(floor((turfCells.x + turfCells.y * on) / turfCells.z)) + gl_InstanceID % turfRows.z;
ivec2 cell = turfRows.w == 1 ? ivec2(col, row) : ivec2(row, col);
vec4 seat = turfDice(cell);
vec2 p = (vec2(cell) + seat.xy) * turfCells.z + foot.xy * turfFor.x;
vec3 toEye = cameraPosition - vec3(p.x, 0.0, p.y);
float dots = length(toEye) * turfDot / ${DOT.toFixed(5)};
float dice = fract(seat.w * 7.31 + foot.w * 3.17);
// Blade by blade, a level gives way to the next, and the last one to the painted ground.
float here = smoothstep(dice * 0.7, dice * 0.7 + 0.3, turfCover(dots, turfFor.x));
if (turfFor.y > 0.0) here *= smoothstep(dice * 0.7, dice * 0.7 + 0.3, 1.0 - turfCover(dots, turfFor.y));
// Rows go one after the other when a view runs too far across the lawn for all of them.
if (((row / turfRows.y) & 1) == 1) here *= smoothstep(0.0, 0.3, turfCells.w * 1.3 - fract(dice * 5.0));
vec3 transformed = vec3(p.x, -1.0, p.y);
vBlade = vec2(along.x, dice);
vTurf = vec3(0.0);
float edge = here > 0.0 ? turfEdge(p) : -1.0;
// Single blades reach out over the dirt, and they get thin before they end.
here *= smoothstep(-0.02, 0.05, edge - (dice - 0.4) * 0.10);
if (here > 0.0) {
  float tall = textureLod(detailMap, p * 0.42, 0.0).g;
  float high = turfLook.x * (0.6 + 0.55 * foot.w) * (0.8 + 0.4 * tall) * turfSize.y * here;
  // Farther off, tufts of their own height are what is left of the relief.
  high *= 1.0 + (seat.w - 0.5) * 0.8 * (1.0 - 1.0 / turfSize.x);
  float wide = turfLook.y * turfSize.x * (0.7 + 0.6 * dice);
  // Where rows are left out, the others make up for a part of them.
  wide *= min(1.7, inversesqrt((1.0 + turfCells.w) / float(2 * turfRows.y)));
  if (heldBall.w > 0.0) {
    // What a ball has pushed aside stands up round it.
    float away = length(vec3(p.x, 0.0, p.y) - heldBall.xyz) / heldBall.w;
    high *= 1.0 + 0.9 * ballRests * smoothstep(0.9, 1.2, away) * (1.0 - smoothstep(1.4, 2.2, away));
    // Those that a fast ball passes streak as the lawn does, and none stands sharply before it.
    high *= mix(0.3, 1.0, max(ballRests, smoothstep(1.4, 2.4, away)));
  }
  float turned = foot.z + seat.z * 6.2832;
  vec2 way = vec2(cos(turned), sin(turned));
  // Every which way, but more the way that the mower went.
  vec2 lean = (way * (0.25 + 0.75 * dice) + turfLay(p) * 0.45) * turfLook.z;
  // What the ball went over lies down the way it went, and shows its paler side.
  vec2 went;
  float pressed = trailPress(p, went);
  vec2 away;
  float trod = treadPress(p, away);
  if (trod > pressed) {
    pressed = trod;
    went = away;
  }
  // They lie their whole length, side by side, so they cover more.
  wide *= 1.0 + 0.8 * pressed;
  float t = along.x;
  vec3 stem = vec3(lean.x * t * t, t * (1.0 - 0.35 * min(1.0, dot(lean, lean)) * t), lean.y * t * t) * high;
  stem = mix(stem, vec3(went.x * t, 0.12 + 0.1 * t, went.y * t) * high, pressed);
  transformed = vec3(p.x, 0.0, p.y) + stem + vec3(-way.y, 0.0, way.x) * along.y * wide * 0.5 * (1.0 - t * 0.3);
  if (heldBall.w > 0.0) {
    // Under a ball they are pressed flat, and round it they are pushed aside.
    vec3 off = transformed - heldBall.xyz;
    float r = heldBall.w * 1.02;
    if (length(off) < r) {
      off.xz += normalize(off.xz + way * 0.001) * 0.004;
      off.y = min(off.y, -0.2 * heldBall.w);
      transformed = heldBall.xyz + normalize(off) * r;
      transformed.y = max(transformed.y, 0.001);
    }
  }
  // Paint is taken from what is right below, or lines and logos would grow whiskers.
  vTurf = turfColor(transformed.xz, toEye);
  // Tufts stand a little apart from each other, which is what is left to see from a seat.
  vTurf *= 1.0 + (seat.w - 0.5) * 0.5 * (1.0 - 1.0 / turfSize.x);
}
`;

export interface Turf {
  meshes: Mesh[];
  /** Metres to a dot of the picture for each metre from the camera. */
  dots: IUniform<number>;
  /** Finds the places for all levels: to be called by whatever is drawn first. */
  place: Mesh["onBeforeRender"];
  dispose(): void;
}

/** Blades of grass that stand up from the ground wherever it looks large, on what groundColor paints as grass. */
export const createTurf = (uniforms: Record<string, IUniform>, look: TurfLook): Turf => {
  const [bent, straight] = [look.bends, false].map((bends) => tuftGeometry(look.blades, bends)) as [
    BufferGeometry,
    BufferGeometry,
  ];
  const most = Math.round(look.tufts * THICKER);
  const counts = Array.from({ length: LEVELS }, (_, i) => (i ? most : look.tufts));
  const dot = { value: 0 };
  const size = new Vector2();
  const levels = counts.map((most, i) => ({
    most,
    upTo: 2 ** i,
    // Cells hold one tuft each, and those of the coarser levels are larger.
    cell: ((i ? FINEST / Math.sqrt(THICKER) : FINEST) * 2 ** i) / Math.sqrt(look.tufts),
    rows: { value: new Vector4(0, 1, 1, 1) },
    cells: { value: new Vector4(0, 0, 1, 1) },
  }));
  const meshes = levels.map(({ rows, cells, upTo }, level) => {
    const geometry = new InstancedBufferGeometry();
    const tuft = level ? straight : bent;
    geometry.index = tuft.index;
    for (const [name, attribute] of Object.entries(tuft.attributes)) geometry.setAttribute(name, attribute); // prettier-ignore
    geometry.instanceCount = counts[level]!;
    const material = new MeshStandardMaterial({ roughness: 1, metalness: 0, side: DoubleSide, color: new Color(1, 1, 1) }); // prettier-ignore
    material.defines = { ...material.defines, OPEN_GROUND: "" };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, nearBall, grassTrail, {
        turfRows: rows,
        turfCells: cells,
        turfFor: { value: new Vector2(upTo, level ? upTo / 2 : 0) },
        turfDot: dot,
        turfSize: { value: new Vector2(WIDER ** level, SHORTER ** level) },
        turfLook: { value: new Vector3(look.high, look.wide, look.lean) },
      });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${DECLARATIONS}`)
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0);")
        .replace("#include <begin_vertex>", PLACE);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform vec2 turfSize;\nvarying vec3 vTurf;\nvarying vec2 vBlade;",
        )
        .replace(
          "#include <map_fragment>",
          /* glsl */ `
          // Hardly any light gets down to the foot, and the sun shines through the tips.
          float light = mix(0.3, 1.45, pow(clamp(vBlade.x, 0.0, 1.0), 0.8)) * (0.7 + 0.6 * vBlade.y);
          // Farther off, a dot of the picture holds several real blades, light ones and dark ones.
          float apart = max(0.7, 1.0 / turfSize.x);
          diffuseColor.rgb = vTurf * vec3(1.52, 1.52, 1.24) * mix(0.8, light, apart);
          float kind = fract(vBlade.y * 17.0);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.3, 1.1, 0.7), vBlade.x * fract(vBlade.y * 5.0) * 0.6 * apart);
          // Some have a bluer green, and here and there one is dry.
          diffuseColor.rgb *= kind > 0.975 ? mix(vec3(1.0), vec3(1.8, 1.25, 1.4), apart) : mix(vec3(1.12, 1.0, 0.85), vec3(0.8, 0.94, 1.3), kind);`,
        )
        // Lit as the ground is, from whichever side one looks at them, so that near and far match.
        .replace(
          "#include <normal_fragment_begin>",
          "vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;",
        ) // prettier-ignore
        .replace(
          "#include <lights_physical_pars_fragment>",
          `#include <lights_physical_pars_fragment>\n${BALL_LIGHT}`,
        ) // prettier-ignore
        .replace("#include <aomap_fragment>", `#include <aomap_fragment>${BALL_AROUND}`);
    };
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
  });
  const place: Mesh["onBeforeRender"] = (renderer, _scene, camera) => {
    const lens = camera as PerspectiveCamera;
    const height = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
    dot.value = (2 * Math.tan((lens.fov * Math.PI) / 360)) / height;
    levels.forEach(({ rows, cells, upTo, cell, most }, i) => {
      const far = (upTo * DOT) / dot.value;
      // The finer level is still whole up to here.
      const near = i ? 0.3 * far : 0;
      const view = rowsInView(lens, { cell, near, far, most, spread: SPREAD * upTo + cell });
      (meshes[i]!.geometry as InstancedBufferGeometry).instanceCount = view ? view.rows * view.cells : 0; // prettier-ignore
      if (!view) return;
      rows.value.set(view.first, view.every, view.cells, Number(view.alongX));
      cells.value.set(view.start, view.slope, cell, view.between);
    });
  };
  for (const mesh of meshes) mesh.onBeforeRender = place;
  return {
    meshes,
    dots: dot,
    place,
    dispose: () => {
      bent.dispose();
      straight.dispose();
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        (mesh.material as MeshStandardMaterial).dispose();
      }
    },
  };
};
