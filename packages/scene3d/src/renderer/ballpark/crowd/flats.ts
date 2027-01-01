import type { Color, Material, Texture, WebGLProgramParametersWithUniforms } from "three";
import {
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Sphere,
  Vector3,
} from "three";

import { FLAT_POSES, FLAT_SIDES, FLAT_SIZE } from "./flatSheet";
import { Pattern } from "./people";

/**
 * Spectators who are only a picture: two triangles each, all in one drawing job. They fill the seats
 * that a device has no room for whole bodies in, wherever people are too small to tell.
 */

/** Who it is, their body and pose in one number, and how high they are off the ground. */
const CARD = 3;

const VERTEX_DECLARATIONS = /* glsl */ `
attribute vec3 card;
uniform highp sampler2D people;
flat varying vec3 vShirt;
flat varying vec3 vTrim;
flat varying float vStripes;
varying vec2 vChest;
flat varying vec3 vCap;
varying vec2 vPicture;

vec4 personTexel(int id, int k) { return texelFetch(people, ivec2((id % 256) * 3 + k, id / 256), 0); }
vec3 unpackColor(float c) {
  vec3 srgb = vec3(floor(c / 65536.0), floor(mod(c, 65536.0) / 256.0), mod(c, 256.0)) / 255.0;
  return pow(srgb, vec3(2.2));
}
`;

const VERTEX_NORMAL = /* glsl */ `
int id = int(card.x);
vec4 seat = personTexel(id, 0);
vec4 tone = personTexel(id, 1);
vec4 worn = personTexel(id, 2);
vec2 toCamera = cameraPosition.xz - seat.xz;
float bearing = atan(toCamera.x, toCamera.y);
float turned = mod(seat.w - bearing + PI, PI2) - PI;
float side = floor(abs(turned) / (PI / 4.0) + 0.5);
vec2 ahead = normalize(toCamera);
vec3 across = vec3(ahead.y, 0.0, -ahead.x);
// Lit like somebody round: the edges face away.
vec3 objectNormal = normalize(vec3(ahead.x, -0.35 + position.y * 0.7, ahead.y) + across * position.x * 3.5);
`;

const VERTEX_POSITION = /* glsl */ `
vec3 transformed = seat.xyz + (across * position.x * ${FLAT_SIZE.width.toFixed(3)} + vec3(0.0, position.y * ${FLAT_SIZE.height.toFixed(3)}, 0.0)) * worn.z;
transformed.y += card.z;
float pose = mod(card.y, ${FLAT_POSES.length}.0), body = floor(card.y / ${FLAT_POSES.length}.0);
// People turned the other way are the same picture in a mirror. Half a pixel is kept off each edge.
float u = clamp(0.5 + position.x * (turned < 0.0 ? -1.0 : 1.0), 0.01, 0.99);
vPicture = vec2(
  (pose * ${FLAT_SIDES}.0 + side + u) / ${(2 * FLAT_POSES.length * FLAT_SIDES).toFixed(1)},
  1.0 - (body + 1.0 - clamp(position.y, 0.01, 0.99)) / BODIES
);
vShirt = unpackColor(tone.x);
// The shirts that people were photographed in are mostly dull.
if (mod(worn.x, 10.0) == ${Pattern.own}.0) vShirt = mix(vShirt, vec3(dot(vShirt, vec3(0.3, 0.6, 0.1))), 0.6) * 0.6;
vTrim = unpackColor(tone.y);
float kind = mod(worn.x, 10.0);
vStripes = kind == ${Pattern.stripes}.0 ? 1.0 : 0.0;
// Metres from the middle of the chest, for what is printed there. Far away when there is no print.
bool printed = kind == ${Pattern.jersey}.0 || kind == ${Pattern.logo}.0 || kind == ${Pattern.sweater}.0 || kind == ${Pattern.pinstripe}.0;
vChest = vec2(position.x * ${FLAT_SIZE.width.toFixed(3)}, position.y * ${FLAT_SIZE.height.toFixed(3)} - (pose < 1.5 ? 0.99 : 1.33));
if (side > 1.5 || !printed) vChest.x += 9.0;
// Without a cap, the hair is as dark as most people's.
vCap = mod(tone.w, 2.0) > 0.5 ? unpackColor(tone.z) : vec3(0.02, 0.014, 0.01);
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
uniform sampler2D sheet;
flat varying vec3 vShirt;
flat varying vec3 vTrim;
flat varying float vStripes;
varying vec2 vChest;
flat varying vec3 vCap;
varying vec2 vPicture;
`;

const FRAGMENT_COLOR = /* glsl */ `
vec3 worn = texture2D(sheet, vPicture + vec2(0.5, 0.0)).rgb;
// The outline is no color, so take back what reading the sheet as one did to it.
if (worn.g < 0.2) discard;
float printed = 1.0 - smoothstep(0.02, 0.08, length(vChest * vec2(0.6, 1.0)));
float band = vStripes * step(0.5, fract(vChest.y * 9.0));
vec3 shirt = mix(vShirt, vTrim, max(printed * 0.7, band));
diffuseColor.rgb *= texture2D(sheet, vPicture).rgb + shirt * worn.r + vCap * worn.b;
`;

export interface FlatInputs {
  sheet: Texture;
  people: Texture;
  bodies: number;
  rich: boolean;
  /** Share of the park's light that reaches the stands. */
  light: number;
}

function flatMaterial(o: FlatInputs) {
  const material = o.rich ? new MeshStandardMaterial({ roughness: 1 }) : new MeshLambertMaterial();
  material.color.setScalar(o.light);
  material.defines = { ...material.defines, BODIES: o.bodies.toFixed(1) };
  material.customProgramCacheKey = () => "crowd-flat";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.people = { value: o.people };
    shader.uniforms.sheet = { value: o.sheet };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_DECLARATIONS}`)
      .replace("#include <beginnormal_vertex>", VERTEX_NORMAL)
      .replace("#include <begin_vertex>", VERTEX_POSITION);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_DECLARATIONS}`)
      .replace("#include <map_fragment>", FRAGMENT_COLOR);
  };
  return material;
}

export const createFlats = (
  o: FlatInputs & { capacity: number },
  materialFor: (options: FlatInputs) => Material & { color: Color } = flatMaterial,
) => {
  const geometry = new InstancedBufferGeometry();
  const corners = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]);
  geometry.setAttribute("position", new BufferAttribute(corners, 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(12), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const data = new Float32Array(Math.max(1, o.capacity) * CARD);
  const cards = new InstancedBufferAttribute(data, CARD);
  // WebGPU uploads a dynamic attribute on every draw, including the frames reusing the sheet.
  // Let flush() request only the changed range there.
  if (materialFor === flatMaterial) cards.setUsage(DynamicDrawUsage);
  geometry.setAttribute("card", cards);
  geometry.instanceCount = 0;
  geometry.boundingSphere = new Sphere(new Vector3(), 400);

  const material = materialFor(o);
  const mesh = new Mesh(geometry, material);
  mesh.name = "far fans";
  // Whoever is out of the picture never gets here.
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.receiveShadow = true;

  let count = 0;
  return {
    mesh,
    get count(): number {
      return count;
    },
    begin: (): void => {
      count = 0;
    },
    add: (id: number, body: number, pose: number, lift: number): void => {
      const at = count++ * CARD;
      data[at] = id;
      data[at + 1] = body * FLAT_POSES.length + pose;
      data[at + 2] = lift;
    },
    flush: (): void => {
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      if (!count) return;
      cards.clearUpdateRanges();
      cards.addUpdateRange(0, count * CARD);
      cards.needsUpdate = true;
    },
    setLight: (share: number): void => {
      material.color.setScalar(share);
    },
    dispose: (): void => {
      geometry.dispose();
      material.dispose();
    },
  };
};

export type Flats = ReturnType<typeof createFlats>;
