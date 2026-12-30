import {
  BufferAttribute,
  BufferGeometry,
  Color,
  InstancedBufferGeometry,
  type IUniform,
  Mesh,
  MeshStandardMaterial,
  type PerspectiveCamera,
  Vector2,
  Vector4,
} from "three";

import { MOUND_HEIGHT, RUBBER_DISTANCE } from "../../field/geometry";
import { MOUND_CENTRE_Z, MOUND_RADIUS } from "../../field/ground";
import { BALL_AROUND, BALL_LIGHT, nearBall } from "../ballShade";
import { TURF_FLOOR } from "./groundShader";
import { DOT, TURF_DICE, type TurfLook } from "./turf";
import { rowsInView } from "./turfView";
import { pick } from "./variety";

/**
 * Loose dirt that lies on the infield: grains and small clods that catch the sun and throw their own
 * little shade, so that it does not look like a slab of stone. Placed as the blades of grass are,
 * only where the ground looks large enough to tell them apart.
 */

/** Grains near by, and clods that are still to be told apart farther off. */
const LEVELS = [
  { upTo: 3, cell: 2.6, size: 0.01 },
  { upTo: 8, cell: 6.0, size: 0.018 },
] as const;
/** Crumbs that lie in one cell, and metres that they are spread over. */
const CRUMBS = 3;
/** Sides to a crumb. */
const SIDES = 5;
const SEED = 131;

/** A lumpy crumb on a lopsided base, one unit across, and each face's own way out. */
const unit = (v: number[]): number[] => {
  const long = Math.hypot(...v) || 1;
  return v.map((k) => k / long);
};

const clusterGeometry = (): BufferGeometry => {
  const corners: number[] = [];
  const normals: number[] = [];
  const foot: number[] = [];
  for (let i = 0; i < CRUMBS; i++) {
    const at = [pick(SEED, i) - 0.5, pick(SEED, i, 1) - 0.5];
    const size = 0.55 + pick(SEED, i, 2) * 0.9;
    const base = Array.from({ length: SIDES }, (_, k) => {
      const a = ((k + pick(SEED, i, 20 + k) * 0.7) / SIDES) * Math.PI * 2;
      const out = 0.55 + pick(SEED, i, 30 + k) * 0.75;
      return [Math.cos(a) * out, -0.1 + pick(SEED, i, 40 + k) * 0.25, Math.sin(a) * out];
    });
    const top = [pick(SEED, i, 9) - 0.5, 0.3 + pick(SEED, i, 10) * 0.35, pick(SEED, i, 11) - 0.5];
    for (let k = 0; k < SIDES; k++) {
      const [a, b] = [base[(k + 1) % SIDES]!, base[k]!];
      const [u, v] = [a, b].map((c) => c.map((w, j) => w - top[j]!));
      const face = unit([
        u![1]! * v![2]! - u![2]! * v![1]!,
        u![2]! * v![0]! - u![0]! * v![2]!,
        u![0]! * v![1]! - u![1]! * v![0]!,
      ]);
      for (const corner of [top, a, b]) {
        // Half a face and half a ball, so that it is a lump and not a cut stone.
        const out = unit([corner[0]!, corner[1]! + 0.3, corner[2]!]);
        corners.push(...corner.map((w) => w * size));
        normals.push(...unit(face.map((w, j) => w + out[j]!)));
        foot.push(at[0]!, at[1]!, pick(SEED, i, 12), size);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("foot", new BufferAttribute(new Float32Array(foot), 4));
  return geometry;
};

const n = (k: number) => k.toFixed(4);

const DECLARATIONS = /* glsl */ `
attribute vec4 foot;
uniform vec4 heldBall;
uniform ivec4 turfRows;
uniform vec4 turfCells;
uniform vec2 turfFor;
uniform float turfDot;
// Metres across a crumb.
uniform float crumb;
varying vec3 vCrumb;
${TURF_FLOOR}
${TURF_DICE}
/** As groundHeight has it, on and around the mound. */
float moundAt(vec2 p) {
  if (length(p - vec2(0.0, ${n(MOUND_CENTRE_Z)})) > ${n(MOUND_RADIUS)}) return 0.0;
  float top = max(0.0, max(abs(p.x) - 0.76, abs(p.y + ${n(RUBBER_DISTANCE)}) - 0.45));
  float r = length(p - vec2(0.0, ${n(MOUND_CENTRE_Z)}));
  return ${n(MOUND_HEIGHT)} * max(smoothstep(0.0, 1.0, (${n(MOUND_RADIUS)} - r) / 1.95), smoothstep(0.0, 1.0, 1.0 - top / 0.6));
}
`;

const PLACE = /* glsl */ `
int nth = gl_InstanceID / turfRows.z;
int row = turfRows.x + nth * turfRows.y;
float on = float(nth * turfRows.y) * turfCells.z;
int col = int(floor((turfCells.x + turfCells.y * on) / turfCells.z)) + gl_InstanceID % turfRows.z;
ivec2 cell = turfRows.w == 1 ? ivec2(col, row) : ivec2(row, col);
vec4 seat = turfDice(cell);
vec2 middle = (vec2(cell) + seat.xy) * turfCells.z;
vec2 p = middle + foot.xy * turfCells.z * 1.6;
vec3 toEye = cameraPosition - vec3(p.x, 0.0, p.y);
float dots = length(toEye) * turfDot / ${DOT.toFixed(5)};
float dice = fract(seat.w * 7.31 + foot.z * 3.17);
float here = smoothstep(dice * 0.7, dice * 0.7 + 0.3, 1.0 - smoothstep(0.35, 1.0, dots / turfFor.x));
if (turfFor.y > 0.0) here *= smoothstep(dice * 0.7, dice * 0.7 + 0.3, smoothstep(0.35, 1.0, dots / turfFor.y));
// Only on the dirt, and a few that have been kicked onto the edge of the grass.
if (here > 0.0) here *= smoothstep(-0.05, 0.03, -turfEdge(p) + (dice - 0.8) * 0.1);
vec3 transformed = vec3(p.x, -1.0, p.y);
vCrumb = vec3(0.0);
if (here > 0.0) {
  float turn = seat.z * 6.2832 + foot.z * 6.2832;
  mat2 around = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  // Most are grains, and here and there one is a small clod.
  float large = fract(seat.w * 13.7 + foot.z * 5.3);
  vec3 own = position * crumb * 0.5 * (0.75 + 0.5 * dice + step(0.95, large) * 1.4) * here;
  own.xz = around * own.xz;
  float ground = moundAt(p);
  transformed = vec3(p.x, ground + 0.0005, p.y) + own;
  // Under a ball they are pressed flat.
  if (heldBall.w > 0.0 && length(transformed - heldBall.xyz) < heldBall.w * 1.02)
    transformed.y = max(ground + 0.0005, heldBall.y - sqrt(max(0.0, heldBall.w * heldBall.w * 1.05 - dot(transformed.xz - heldBall.xz, transformed.xz - heldBall.xz))));
  // The clay's own colors, dry crumbs paler and ones from below darker, dark while it is wet.
  float tone = textureLod(detailMap, p * 0.42, 0.0).g;
  vec3 clay = mix(vec3(0.128, 0.064, 0.034), vec3(0.212, 0.118, 0.067), tone);
  float kind = fract(seat.w * 3.9 + foot.z * 9.1);
  clay *= 0.72 + 0.6 * kind * kind + step(0.95, kind) * 0.15;
  float soaked = clamp(pow(wetness, 0.6), 0.0, 1.0) * step(0.001, wetness);
  vCrumb = clay * mix(vec3(1.0), vec3(0.58, 0.54, 0.52), max(soaked, careWater.x * 0.7));
}
`;

export interface Crumbs {
  meshes: Mesh[];
  /** Finds the places; `dots` is filled in by whatever is drawn first. */
  place: Mesh["onBeforeRender"];
  dispose(): void;
}

export const createCrumbs = (
  uniforms: Record<string, IUniform>,
  look: TurfLook,
  dots: IUniform<number>,
): Crumbs => {
  const cluster = clusterGeometry();
  const most = look.tufts;
  const size = new Vector2();
  const levels = LEVELS.map((level) => ({
    ...level,
    metres: level.cell / Math.sqrt(look.tufts),
    rows: { value: new Vector4(0, 1, 1, 1) },
    cells: { value: new Vector4(0, 0, 1, 1) },
  }));
  const meshes = levels.map(({ rows, cells, upTo, size: across }, level) => {
    const geometry = new InstancedBufferGeometry();
    for (const [name, attribute] of Object.entries(cluster.attributes)) geometry.setAttribute(name, attribute); // prettier-ignore
    geometry.instanceCount = most;
    const material = new MeshStandardMaterial({ roughness: 1, metalness: 0, color: new Color(1, 1, 1) }); // prettier-ignore
    material.defines = { ...material.defines, OPEN_GROUND: "" };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, nearBall, {
        turfRows: rows,
        turfCells: cells,
        turfFor: { value: new Vector2(upTo, level ? LEVELS[level - 1]!.upTo : 0) },
        turfDot: dots,
        crumb: { value: across },
      });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\nuniform vec4 careWater;\n${DECLARATIONS}`)
        .replace(
          "#include <beginnormal_vertex>",
          /* glsl */ `
          vec3 objectNormal = vec3(normal);
          {
            // Turned as the crumb is; the dice are those of PLACE.
            int k = gl_InstanceID / turfRows.z;
            int r = turfRows.x + k * turfRows.y;
            int c = int(floor((turfCells.x + turfCells.y * float(k * turfRows.y) * turfCells.z) / turfCells.z)) + gl_InstanceID % turfRows.z;
            vec4 dice = turfDice(turfRows.w == 1 ? ivec2(c, r) : ivec2(r, c));
            float turn = dice.z * 6.2832 + foot.z * 6.2832;
            objectNormal = normalize(objectNormal + vec3(0.0, 1.1, 0.0));
            objectNormal.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * objectNormal.xz;
          }`,
        )
        .replace("#include <begin_vertex>", PLACE);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vCrumb;")
        .replace("#include <map_fragment>", "diffuseColor.rgb = vCrumb * 1.08;")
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
    const dot = (2 * Math.tan((lens.fov * Math.PI) / 360)) / height;
    dots.value = dot;
    levels.forEach(({ rows, cells, upTo, metres }, i) => {
      const far = (upTo * DOT) / dot;
      const near = i ? 0.3 * far : 0;
      const view = rowsInView(lens, { cell: metres, near, far, most, spread: metres * 2 });
      (meshes[i]!.geometry as InstancedBufferGeometry).instanceCount = view ? view.rows * view.cells : 0; // prettier-ignore
      if (!view) return;
      rows.value.set(view.first, view.every, view.cells, Number(view.alongX));
      cells.value.set(view.start, view.slope, metres, view.between);
    });
  };
  for (const mesh of meshes) mesh.onBeforeRender = place;
  return {
    meshes,
    place,
    dispose: () => {
      cluster.dispose();
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        (mesh.material as MeshStandardMaterial).dispose();
      }
    },
  };
};
