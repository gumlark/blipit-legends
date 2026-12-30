import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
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
import { pick } from "./variety";

/** How the lawn is kept: metres high and wide, how far blades lean, and how many there are. */
export interface TurfLook {
  high: number;
  wide: number;
  lean: number;
  /** To a tuft, and tufts to each level. */
  blades: number;
  tufts: number;
  /** Whether blades close by bend. It takes three times the triangles. */
  bends: boolean;
}

/** The lawn for each picture setting: fewer and wider blades where the picture has to be cheap. */
export const LAWNS: Record<QualityLevel, TurfLook> = {
  low: { high: 0.024, wide: 0.0066, lean: 1.5, blades: 8, tufts: 5500, bends: false },
  medium: { high: 0.028, wide: 0.0046, lean: 1.5, blades: 10, tufts: 7000, bends: true },
  high: { high: 0.028, wide: 0.0036, lean: 1.5, blades: 11, tufts: 12000, bends: true },
  ultra: { high: 0.028, wide: 0.0034, lean: 1.5, blades: 13, tufts: 16000, bends: true },
};

/** Metres from side to side of the finest level. Each next one is twice as large, of wider blades. */
const TILE = 3;
const LEVELS = 3;
/** How much wider and shorter the blades of each next level are. */
const WIDER = 1.6;
const SHORTER = 0.8;
/** Metres from the camera up to which the finest level is used, however long the lens is. */
export const REACH = 3;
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

const DECLARATIONS = /* glsl */ `
attribute vec2 along;
attribute vec4 foot;
attribute vec4 seat;
uniform vec4 heldBall;
uniform float ballRests;
// Middle of the level's tile, its size and how much wider its blades are; and those of the finer one.
uniform vec4 turfTile;
uniform vec4 turfFiner;
// Metres to a dot for each metre from the camera.
uniform float turfDot;
// How much wider and shorter this level's blades are.
uniform vec2 turfSize;
// Metres high and wide, and how far they lean.
uniform vec3 turfLook;
varying vec3 vTurf;
varying vec2 vBlade;
${TURF_FLOOR}
/** How much of the lawn a level covers at a place: near enough to the camera, and on its tile. */
float turfCover(vec2 p, vec4 tile, float dots) {
  vec2 off = abs(p - tile.xy) / tile.z;
  return (1.0 - smoothstep(0.36, 0.49, max(off.x, off.y))) * (1.0 - smoothstep(0.6, 1.0, dots / tile.w));
}
`;

const PLACE = /* glsl */ `
vec2 p = turfTile.xy + (fract(seat.xy - turfTile.xy / turfTile.z) - 0.5) * turfTile.z + foot.xy * turfTile.w;
vec3 toEye = cameraPosition - vec3(p.x, 0.0, p.y);
float dots = length(toEye) * max(turfDot / ${DOT.toFixed(5)}, ${(1 / REACH).toFixed(5)});
float dice = fract(seat.w * 7.31 + foot.w * 3.17);
// Blade by blade, a level gives way to the next, and the last one to the painted ground.
float here = smoothstep(dice * 0.7, dice * 0.7 + 0.3, turfCover(p, turfTile, dots));
if (turfFiner.z > 0.0) here *= smoothstep(dice * 0.7, dice * 0.7 + 0.3, 1.0 - turfCover(p, turfFiner, dots));
vec3 transformed = vec3(p.x, -1.0, p.y);
vBlade = vec2(along.x, dice);
vTurf = vec3(0.0);
float edge = here > 0.0 ? turfEdge(p) : -1.0;
// Single blades reach out over the dirt, and they get thin before they end.
here *= smoothstep(-0.02, 0.05, edge - (dice - 0.4) * 0.10);
if (here > 0.0) {
  float tall = textureLod(detailMap, p * 0.42, 0.0).g;
  float high = turfLook.x * (0.6 + 0.55 * foot.w) * (0.8 + 0.4 * tall) * turfSize.y * here;
  float wide = turfLook.y * turfSize.x * (0.7 + 0.6 * dice);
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
  float t = along.x;
  vec3 stem = vec3(lean.x * t * t, t * (1.0 - 0.35 * min(1.0, dot(lean, lean)) * t), lean.y * t * t) * high;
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

/** Blades of grass that stand up from the ground near the camera, wherever groundColor paints grass. */
export const createTurf = (uniforms: Record<string, IUniform>, look: TurfLook): Turf => {
  const [bent, straight] = [look.bends, false].map((bends) => tuftGeometry(look.blades, bends)) as [
    BufferGeometry,
    BufferGeometry,
  ];
  // Wider blades lie farther apart, so the coarser levels need more of them to look as thick.
  const most = Math.round(look.tufts * 1.6);
  const counts = [look.tufts, most, most, most];
  const seats = Float32Array.from({ length: most * 4 }, (_, i) => pick(SEED + 1, i >> 2, i & 3));
  const seat = new InstancedBufferAttribute(seats, 4);
  const dot = { value: 0 };
  const size = new Vector2();
  const ahead = new Vector3();
  const tiles = Array.from({ length: LEVELS + 1 }, (_, i) => ({
    value: i ? new Vector4(0, 0, TILE * 2 ** (i - 1), 2 ** (i - 1)) : new Vector4(),
  }));
  const meshes = tiles.slice(1).map((tile, level) => {
    const geometry = new InstancedBufferGeometry();
    const tuft = level < 2 ? bent : straight;
    geometry.index = tuft.index;
    for (const [name, attribute] of Object.entries(tuft.attributes)) geometry.setAttribute(name, attribute); // prettier-ignore
    geometry.setAttribute("seat", seat);
    geometry.instanceCount = counts[level]!;
    const material = new MeshStandardMaterial({ roughness: 1, metalness: 0, side: DoubleSide, color: new Color(1, 1, 1) }); // prettier-ignore
    material.defines = { ...material.defines, OPEN_GROUND: "" };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, nearBall, {
        turfTile: tile,
        turfFiner: tiles[level],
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
          float apart = 1.0 / turfSize.x;
          diffuseColor.rgb = vTurf * vec3(1.36, 1.36, 1.1) * mix(0.8, light, apart);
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
    ahead.set(0, 0, -1).transformDirection(lens.matrixWorld);
    const { x, y, z } = lens.position;
    const flat = Math.hypot(ahead.x, ahead.z) || 1;
    const hits = ahead.y < -0.001 ? (y * flat) / -ahead.y : Infinity;
    // The nearest ground in the picture is at the bottom of it, which can be shifted.
    const down =
      Math.asin(Math.max(-1, Math.min(1, -ahead.y))) +
      Math.atan((1 - lens.projectionMatrix.elements[9]!) / lens.projectionMatrix.elements[5]!);
    const nearest = down <= 0 ? Infinity : y / Math.sin(Math.min(down, Math.PI / 2));
    // How coarse a level has to be for each metre from the camera.
    const coarse = Math.max(dot.value / DOT, 1 / REACH);
    tiles.forEach(({ value }, i) => {
      if (!i) return;
      // Round the middle of the picture, or as far ahead as this level is for.
      const far = Math.min(hits, (value.w * 0.6) / coarse);
      value.x = x + (ahead.x / flat) * far;
      value.y = z + (ahead.z / flat) * far;
      // Where none of the ground in the picture is close enough, there is nothing to draw.
      (meshes[i - 1]!.geometry as InstancedBufferGeometry).instanceCount =
        nearest * coarse < value.w ? counts[i - 1]! : 0;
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
