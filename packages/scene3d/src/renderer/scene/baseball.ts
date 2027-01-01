import type { Material, WebGLProgramParametersWithUniforms } from "three";
import {
  BufferGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  MeshStandardMaterial,
  ShaderChunk,
  Vector2,
  Vector3,
  Vector4,
} from "three";

import type { Vec3 } from "../../field/geometry";
import { BALL_RADIUS } from "../../field/geometry";
import { seamDirection, seamPoint, STITCHES } from "../../field/seam";
import { FINE_SHADOW, nearBall, SHADOW_BEFORE } from "../ballShade";

/**
 * A baseball: rubbed white leather and one raised seam with red stitches. Nothing is downloaded.
 * Every corner knows how far along the seam it is and how far beside it, and the shader sews from
 * that, so the stitches stay sharp however close a camera gets.
 */

/** Corners between those of an icosahedron; enough for a round outline in a close-up. */
const DETAIL = 11;
/** Points of the seam tried first, before looking closer around the nearest. */
const COARSE = 80;

const nearestOnSeam = (p: Vec3): { along: number; aside: number; way: Vec3 } => {
  const off = (along: number): number => {
    const q = seamPoint(along);
    return (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
  };
  let along = 0;
  let least = Infinity;
  for (let i = 0; i < COARSE; i++) {
    const here = off(i / COARSE);
    if (here < least) [least, along] = [here, i / COARSE];
  }
  for (let step = 0.5 / COARSE; step > 1e-6; step /= 2)
    for (const next of [along - step, along + step]) {
      const here = off(next);
      if (here < least) [least, along] = [here, next];
    }
  const [q, way] = [seamPoint(along), seamDirection(along)];
  // Which of the two covers it is on: left or right of the seam, seen from outside.
  const left =
    (q[1] * way[2] - q[2] * way[1]) * p[0] +
    (q[2] * way[0] - q[0] * way[2]) * p[1] +
    (q[0] * way[1] - q[1] * way[0]) * p[2];
  const angle = 2 * Math.asin(Math.min(1, Math.sqrt(least) / 2));
  return { along: (along + 1) % 1, aside: Math.sign(left) * angle, way };
};

/** Length of the seam up to each of many points of it, so stitches come out evenly spaced. */
const lengths = ((): readonly number[] => {
  const sums = [0];
  let last = seamPoint(0);
  for (let i = 1; i <= 1024; i++) {
    const next = seamPoint(i / 1024);
    sums.push(sums[i - 1] + Math.hypot(next[0] - last[0], next[1] - last[1], next[2] - last[2]));
    last = next;
  }
  return sums.map((sum) => sum / sums[1024]);
})();
const evenly = (along: number): number => {
  const at = along * 1024;
  const i = Math.min(1023, Math.floor(at));
  return lengths[i] + (lengths[i + 1] - lengths[i]) * (at - i);
};

const shapes = new Map<number, BufferGeometry>();
/** Its `seam` attribute: stitches along the seam, and radians beside it. `way` is where the seam goes. */
export const baseballShape = (detail = DETAIL): BufferGeometry => {
  const made = shapes.get(detail);
  if (made) return made;
  const ball = new IcosahedronGeometry(1, detail);
  const corners = ball.getAttribute("position");
  const known = new Map<string, { stitch: number; aside: number; way: Vec3 }>();
  const seam: number[] = [];
  const ways: number[] = [];
  for (let i = 0; i < corners.count; i++) {
    const p: Vec3 = [corners.getX(i), corners.getY(i), corners.getZ(i)];
    const key = p.map((v) => v.toFixed(5)).join();
    let at = known.get(key);
    if (!at) {
      const { along, aside, way } = nearestOnSeam(p);
      known.set(key, (at = { stitch: evenly(along) * STITCHES, aside, way }));
    }
    let { stitch } = at;
    // The seam closes on itself: a triangle across the join goes on counting.
    if (i % 3) {
      const first = seam[(i - (i % 3)) * 2];
      stitch += Math.round((first - stitch) / STITCHES) * STITCHES;
    }
    seam.push(stitch, at.aside);
    ways.push(...at.way);
  }
  const shape = new BufferGeometry();
  shape.setAttribute(
    "position",
    new Float32BufferAttribute(
      corners.array.map((v) => v * BALL_RADIUS),
      3,
    ),
  );
  shape.setAttribute("normal", new Float32BufferAttribute(corners.array.slice(), 3));
  shape.setAttribute("seam", new Float32BufferAttribute(seam, 2));
  shape.setAttribute("way", new Float32BufferAttribute(ways, 3));
  ball.dispose();
  shapes.set(detail, shape);
  return shape;
};

const VARYINGS = /* glsl */ `
varying vec2 vSeam;
varying vec3 vCover;
varying vec2 vBlur;
`;

const SEWING = /* glsl */ `
${VARYINGS}
uniform float ground;
uniform float soil;
uniform float wear;
uniform vec3 below;
float corner(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 4375.5); }
float lumps(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f *= f * (3.0 - 2.0 * f);
  vec2 o = vec2(0.0, 1.0);
  return mix(
    mix(mix(corner(i), corner(i + o.yxx), f.x), mix(corner(i + o.xyx), corner(i + o.yyx), f.x), f.y),
    mix(mix(corner(i + o.xxy), corner(i + o.yxy), f.x), mix(corner(i + o.xyy), corner(i + o.yyy), f.x), f.y),
    f.z);
}
// How much of a stretch from a to b a spot of this width covers.
float within(float a, float b, float x, float width) {
  return clamp((x - a) / width + 0.5, 0.0, 1.0) * clamp((b - x) / width + 0.5, 0.0, 1.0);
}
// Each stitch is a V: on both sides the thread runs from a hole back to the middle of the seam.
float threadOf(vec2 seam, vec2 width) {
  float side = abs(seam.y);
  float along = fract(seam.x + side * 5.5) - 0.5;
  float thread = mix(within(-0.24, 0.24, along, max(0.12, width.x)), 0.48, smoothstep(0.5, 1.2, width.x));
  return thread * within(0.012, 0.118, side, width.y);
}
vec3 bumped(vec3 at, vec3 n, float height) {
  vec3 dx = dFdx(at), dy = dFdy(at);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 slope = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize(abs(det) * n - slope);
}
`;

/** How far each spot moves past the seam, and along it, while the shutter is open. */
const BLUR = /* glsl */ `
vec3 moved = cross(smear, normal);
vBlur = vec2(dot(moved, way) * ${(STITCHES / 12).toFixed(1)}, dot(moved, cross(normal, way)));`;

/** The turn a ball makes while the shutter is open: its axis, seen by the ball, times radians. */
export interface Smear {
  value: Vector3;
}

/** What lies around a ball. */
export interface Surroundings {
  /** 1 on the ground, 0 out of its reach. */
  ground: { value: number };
  /** The color that light has when it comes up from there. */
  below: { value: Vector3 };
  /** Metres that blades of grass stand up round it, 0 without any, and the height of the ground there. */
  grass: { value: Vector2 };
  /** How dirty the leather is, 0 to 1. */
  soil: { value: number };
  /** How much it has been through, 0 to 1. A new ball is only rubbed evenly with mud. */
  wear: { value: number };
  /** In a hand: from the middle of the ball to where the light comes in, and how much of it is held. */
  opens: { value: Vector4 };
  /** How far what holds it stands up round it, in radii past its middle, how shut a glove is, and
   * how much of it is in a bare hand. */
  rim: { value: Vector3 };
}

/** On the ground it keeps the sky's light from its own underside; the little that is left is the ground's. */
const RESTING = /* glsl */ `
float facesDown = smoothstep(-0.55, 0.9, -transformDirectionByInverseViewMatrix(normal, viewMatrix).y);
vec3 fromBelow = mix(vec3(1.0), below * mix(1.0, grass.x > 0.0 ? 0.55 : 0.3, facesDown), ground * facesDown);
// All the park's grass is in the light around, but what comes up here is the color of this ground.
reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(luminance(reflectedLight.indirectDiffuse)), 0.85 * ground * facesDown);
reflectedLight.indirectDiffuse *= fromBelow;
reflectedLight.indirectSpecular *= fromBelow;`;

/**
 * In a glove it lies in a cup of leather. Light from all around comes in only where that is open,
 * and what is left deep inside has come off the leather.
 */
const CUPPED = /* glsl */ `
if (opens.w > 0.0) {
  float outward = dot(transformDirectionByInverseViewMatrix(normal, viewMatrix), opens.xyz);
  float open = smoothstep(-0.55, 1.05, outward) * mix(1.0, 0.65, rim.y);
  vec3 inside = 0.12 * vec3(1.0, 0.65, 0.42) + 0.88 * open * mix(vec3(1.0, 0.84, 0.68), vec3(1.0), open);
  // The green of the grass doesn't get in there either.
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(luminance(reflectedLight.indirectDiffuse)), 0.8 * opens.w * (1.0 - open));
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), inside, opens.w);
  // Its white is kept low so that the sun doesn't burn it out. In the shade of a hand it would be gray.
  reflectedLight.indirectDiffuse *= 1.0 + 0.35 * rim.z;
  reflectedLight.indirectSpecular *= mix(1.0, open, opens.w);
#if NUM_DIR_LIGHTS > 0
  // The sun that falls into the open glove comes back off the leather, in its color.
  if (isFineBall)
    reflectedLight.indirectDiffuse += opens.w * (1.0 - open) * max(0.0, dot(fineLamp.xyz, opens.xyz)) * 0.6 * sunHere * lining * BRDF_Lambert(material.diffuseColor);
#endif
}`;

/** The sun reaches it only past the rim. The park's shadows are too coarse for one glove. */
const PAST_RIM = /* glsl */ `
${FINE_SHADOW}
uniform vec4 heldBall;
uniform vec3 lining;
uniform vec4 opens;
uniform vec3 rim;
uniform vec2 grass;
/** How much of a lamp blades of grass keep from a place on the ball: thin pointed shadows, denser lower down. */
float behindBlades(vec3 place, vec3 lamp) {
  if (grass.x <= 0.0) return 0.0;
  vec3 at = cameraPosition + place * mat3(viewMatrix), way = lamp * mat3(viewMatrix);
  float low = 1.0 - (at.y - grass.y) / grass.x;
  if (low <= 0.0) return 0.0;
  // Seen along the light, each blade is a strip that leans a little and ends in a point.
  float across = dot(at.xz, normalize(vec2(-way.z, way.x) + 1e-5));
  float shade = 0.0;
  for (int i = 0; i < 3; i++) {
    float strip = (across + at.y * (float(i) - 1.0) * 0.55) * (190.0 + 40.0 * float(i)) + 7.3 * float(i);
    float tall = corner(vec3(floor(strip), float(i), 3.0));
    float width = 0.42 * clamp((low - 0.75 * tall) * 2.2, 0.0, 1.0);
    shade = max(shade, 1.0 - smoothstep(width - 0.12, width + 0.12, abs(fract(strip) - 0.5) + 0.12 * step(width, 0.001)));
  }
  return 0.8 * shade * smoothstep(0.0, 0.15, low);
}
/** Whether this is the one ball that the fine map goes with. */
bool isFineBall = false;
/** What comes of its lamp to the place where the ball is. */
vec3 sunHere = vec3(0.0);
void RE_Direct_Cupped(const in IncidentLight lamp, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  IncidentLight directLight = lamp;
  vec3 axis = (viewMatrix * vec4(opens.xyz, 0.0)).xyz;
  directLight.color *= 1.0 - behindBlades(geometryPosition, lamp.direction);
  if (isFineLamp(lamp.direction)) {
    // The real shadow of the rim, the web or a finger.
    directLight.color *= fineLight(geometryPosition, geometryNormal);
    sunHere += lamp.color;
  }
  if (!isFineBall || !isFineLamp(lamp.direction)) {
    float up = dot(lamp.direction, axis);
    float height = dot(geometryNormal, axis) + 2.2 * up / sqrt(max(0.02, 1.0 - up * up));
    directLight.color *= 1.0 - 0.9 * opens.w * (1.0 - smoothstep(rim.x - 0.5, rim.x + 0.5, height));
  }
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Cupped
`;

/**
 * Leather up close: fine pebbles with creases between them, uneven from the mud that umpires rub
 * into every new ball, and nicks and smudges once it has been through something. It all fades before it gets finer than the picture.
 */
const LEATHER = /* glsl */ `
float spot = max(length(fwidth(vCover)), length(vBlur * vec2(${(12 / STITCHES).toFixed(3)}, 1.0)));
float fine = 1.0 - smoothstep(0.012, 0.04, spot);
float pores = 0.0;
if (fine > 0.0) {
  float small = lumps(vCover * 62.0), large = lumps(vCover * 27.0 + 3.0);
  float creases = 1.0 - smoothstep(0.0, 0.11, abs(small - 0.5)) + 0.5 * (1.0 - smoothstep(0.0, 0.05, abs(large - 0.5)));
  pores = fine * creases * (0.55 + 0.9 * lumps(vCover * 3.1));
  diffuseColor.rgb *= 1.0 - 0.16 * pores * (1.0 - thread);
  float nicks = smoothstep(0.83, 0.9, lumps(vCover * vec3(17.0, 31.0, 23.0) + 5.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.24, 0.17), 0.5 * wear * fine * nicks * (1.0 - thread));
}
float rub = lumps(vCover * 2.3 + 7.0) * 0.5 + lumps(vCover * 6.1) * 0.3 + lumps(vCover * 15.0) * 0.2;
diffuseColor.rgb *= mix(vec3(0.99, 1.0, 1.01), vec3(0.74, 0.68, 0.57), mix(0.35, smoothstep(0.36, 0.74, rub), min(1.0, 0.25 + 1.6 * wear)) * (1.0 - smoothstep(0.1, 0.5, spot)));`;

/** Scuffs and smudges, on the same places of the leather however it turns. */
const DIRTY = /* glsl */ `
if (soil > 0.0) {
  float patches = lumps(vCover * 1.9 + 4.0) * 0.65 + lumps(vCover * 5.0) * 0.35;
  // It slides a little as it hops, so the marks are short strokes and not dots.
  float strokes = max(lumps(vCover * vec3(26.0, 5.0, 19.0)), lumps(vCover * vec3(6.0, 23.0, 21.0) + 9.0));
  float rubbed = smoothstep(0.68 - 0.42 * soil, 0.95 - 0.3 * soil, patches);
  float scuffs = smoothstep(0.66, 0.9, strokes) * smoothstep(0.3, 0.55, patches);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.31, 0.205, 0.135), clamp(soil * 0.14 + rubbed * 0.42 + soil * scuffs * 0.7, 0.0, 0.7));
}`;

function sew(this: MeshStandardMaterial, shader: WebGLProgramParametersWithUniforms): void {
  shader.uniforms.smear = this.userData.smear as Smear;
  Object.assign(shader.uniforms, this.userData.around as Surroundings, nearBall);
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>\nattribute vec2 seam;\nattribute vec3 way;\nuniform vec3 smear;${VARYINGS}`,
    )
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>\nvSeam = seam; vCover = normal;${BLUR}`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${SEWING}`)
    .replace(
      "#include <color_fragment>",
      /* glsl */ `#include <color_fragment>
      vec2 seamWidth = max(fwidth(vSeam), vec2(1e-4)) + abs(vBlur);
      // Too small to see, or a blur, there is nothing left to feel.
      float felt = (1.0 - smoothstep(0.02, 0.07, seamWidth.y)) *
        (1.0 - smoothstep(0.25, 0.7, seamWidth.x)) * smoothstep(0.15, 0.5, dot(normalize(vNormal), normalize(vViewPosition)));
      float side = abs(vSeam.y);
      float thread = threadOf(vSeam, seamWidth);
      // The two covers meet in a dark line, and dirt gathers beside the thread.
      diffuseColor.rgb *= 1.0 - 0.45 * felt * within(-0.012, 0.012, vSeam.y, max(0.012, seamWidth.y));
      diffuseColor.rgb *= 1.0 - 0.14 * felt * within(-0.14, 0.14, vSeam.y, max(0.05, seamWidth.y));
      // Run together, thread and leather would look as good as white: keep the seam in sight.
      float mixed = smoothstep(0.02, 0.09, seamWidth.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.012, 0.022), min(1.0, thread * (1.0 + 1.1 * mixed)));${LEATHER}${DIRTY}`,
    )
    .replace(
      "#include <roughnessmap_fragment>",
      "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, thread);",
    )
    .replace(
      "#include <normal_fragment_maps>",
      /* glsl */ `#include <normal_fragment_maps>
      float beside = (side - 0.055) / 0.045;
      float ridge = 0.0009 * exp(-beside * beside) + 0.00045 * thread - 0.000014 * pores;
      if (felt > 0.0) normal = normalize(mix(normal, bumped(-vViewPosition, normal, ridge), felt));`,
    )
    // The hand that holds it is in the fine map, so the coarse one only adds what is farther off.
    .replace(
      "#include <lights_fragment_begin>",
      `isFineBall = fineLamp.w > 0.0 && heldBall.w > 0.0 && distance(heldBall.xyz, cameraPosition - vViewPosition * mat3(viewMatrix)) < 1.5 * heldBall.w;
      float inHand = isFineBall ? min(1.0, 4.0 * opens.w) : 0.0;
      ${ShaderChunk.lights_fragment_begin.replace(
        "directionalLightShadow.shadowBias",
        `directionalLightShadow.shadowBias - inHand * ${SHADOW_BEFORE.toFixed(6)}`,
      )}`,
    )
    .replace("#include <aomap_fragment>", `#include <aomap_fragment>${RESTING}${CUPPED}`)
    .replace(
      "#include <lights_physical_pars_fragment>",
      `#include <lights_physical_pars_fragment>${PAST_RIM}`,
    )
    .replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;",
    );
}

export const leather = {
  color: "#bfb7a7",
  emissive: "#ffffff",
  roughness: 0.55,
} as const;

export type BallMaterial = Material & { emissiveIntensity: number; userData: { smear: Smear } };

/** Each ball owns one rotation vector. The shader reads the vector that BallView mutates. */
export function withSmear<T extends Material & { emissiveIntensity: number }>(
  material: T,
  value: Vector3,
) {
  return Object.assign(material, {
    userData: {
      ...material.userData,
      smear: { value },
      around: {
        ground: { value: 0 },
        below: { value: new Vector3(1, 1, 1) },
        grass: { value: new Vector2() },
        soil: { value: 0 },
        wear: { value: 0 },
        opens: { value: new Vector4(0, 1, 0, 0) },
        rim: { value: new Vector3() },
      } satisfies Surroundings,
    },
  });
}

export const baseballMaterial = (): MeshStandardMaterial => {
  const material = new MeshStandardMaterial(leather);
  material.onBeforeCompile = sew;
  return withSmear(material, new Vector3());
};
