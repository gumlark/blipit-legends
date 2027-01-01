import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  type Material,
  Mesh,
  type Scene,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from "three";

import { groundHeight } from "../../field/ground";
import { surfaceAt } from "../../field/playingSurface";
import { type Cast, contactSources, type Span } from "./contactSources";

// Visible players normally use two footprints each. Allow for a pile-up,
// both bullpens and all the loose equipment in the same one-draw batch.
const LIMIT = 256;
const corners = [
  [-1, -1],
  [-1, 1],
  [1, 1],
  [1, -1],
] as const;

const geometryFor = () => {
  const geometry = new BufferGeometry();
  const uv = new Float32Array(LIMIT * 8);
  const index = new Uint16Array(LIMIT * 6);
  for (let i = 0; i < LIMIT; i++) {
    const v = i * 4;
    index.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    corners.forEach((point, j) => uv.set(point, i * 8 + j * 2));
  }
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  return geometry;
};

/** The light that casts the shadows. */
export interface MainLight {
  readonly toSun: Vector3;
  /** How much darker it is where that doesn't reach, 0 to 1. */
  readonly shade: number;
}
const OVERHEAD: MainLight = { toSun: new Vector3(0, 1, 0), shade: 0.8 };
/** Metres that players' soft shadows are drawn nearer on grass, or its blades (ballpark/turf.ts) would
 * stand in front of them. On the lowest setting they have no other shadow. */
const OVER_BLADES = 0.05;
/** Metres up at which half of the ball's shadow is left. */
export const HALF_LEFT = 8;
/** The least height of its picture, as a share of its width. */
const LEAST_TALL = 0.35;
/** Metres that the edge of a shadow is soft on the ground, and what each metre up adds: the sun is
 * half a degree wide. */
export const EDGE = { least: 0.005, up: 0.0093 };

/** The directional map supplies the long cast shadow. This soft darkening
 * is only the missing ambient light close to the turf. Use the same batch
 * in daylight, under the floodlights and on the lowest mobile setting.
 *
 * One dot of that map is often larger than the ball, so its cast shadow is drawn here too. Without
 * it nobody can tell how high the ball is, and one that lies there looks pasted on. Where a player
 * already keeps the light off, it adds nothing. */
export const createContactLayer = (
  scene: Scene,
  light: MainLight = OVERHEAD,
  surface?: Material,
) => {
  const geometry = geometryFor();
  const position = new BufferAttribute(new Float32Array(LIMIT * 12), 3).setUsage(DynamicDrawUsage);
  const strength = new BufferAttribute(new Float32Array(LIMIT * 12), 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("strength", strength);
  const material = surface ?? contactMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.name = "field-contact";
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  let count = 0;
  /** One soft oval, `along` and `across` metres from its middle to its edges. */
  const oval = (
    [x, z]: readonly [number, number],
    [ux, uz]: readonly [number, number],
    [along, across]: readonly [number, number],
    dark: number,
    inner = 0,
    isCast = 0,
  ) => {
    for (let i = 0; i < 4; i++) {
      const [u, v] = corners[i];
      const px = x + u * along * ux - v * across * uz;
      const pz = z + u * along * uz + v * across * ux;
      position.setXYZ(count * 4 + i, px, groundHeight(px, pz) + 0.002, pz);
      strength.setXYZ(count * 4 + i, dark, inner, isCast);
    }
    count++;
  };
  const span: Span = (a, b, width, dark = 0.28) => {
    if (count >= LIMIT) return;
    // Fade each end independently. A raised heel leaves only the toe and a
    // nearly vertical bat leaves a small darkening under its lower end.
    const reach = Math.min(0.24, width * 1.6);
    const ga = Math.max(0, a.y - groundHeight(a.x, a.z));
    const gb = a === b ? ga : Math.max(0, b.y - groundHeight(b.x, b.z));
    const gap = Math.min(ga, gb);
    if (gap >= reach) return;
    const close = 1 - gap / reach;
    const portion = Math.max(0, (reach - Math.max(ga, gb)) / (reach - gap));
    const mid = ga <= gb ? portion / 2 : 1 - portion / 2;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const x = a.x + dx * mid,
      z = a.z + dz * mid;
    const length = Math.sqrt(dx * dx + dz * dz);
    const ux = length ? dx / length : 1,
      uz = length ? dz / length : 0;
    const across = width + 0.25 * gap;
    const along = across + (length * portion) / 2;
    const isOnGrass = surfaceAt([x, z]) === "grass";
    oval([x, z], [ux, uz], [along, across], dark * close * close, 0, isOnGrass ? -1 : 0);
  };
  const eye = new Vector3();
  const cast: Cast = (underside, radius, far) => {
    const { x, y, z } = underside;
    const up = Math.max(0, y - groundHeight(x, z));
    const { toSun: toLight, shade } = light;
    const away = (up + radius) / toLight.y;
    const spot = [x - toLight.x * away, z - toLight.z * away] as const;
    const dark = shade / (1 + up / HALF_LEFT);
    if (far < 1 && count < LIMIT) {
      // The true shape: as wide as the ball, and longer the lower the light is.
      const edge = Math.min(radius, EDGE.least + EDGE.up * up);
      const across = radius + edge;
      const flat = Math.hypot(toLight.x, toLight.z);
      const way = flat > 1e-4 ? ([toLight.x / flat, toLight.z / flat] as const) : ([1, 0] as const);
      const inner = Math.max(0.01, (radius - edge) / across);
      oval(spot, way, [across / toLight.y, across], dark * (1 - far), inner, 1);
    }
    if (far <= 0 || count >= LIMIT) return;
    // The oval fades toward its edge, so it reaches out farther than the ball is wide.
    const width = 2.2 * radius;
    const [dx, dy, dz] = [spot[0] - eye.x, eye.y, spot[1] - eye.z];
    const level = Math.hypot(dx, dz) || 1;
    // Seen from low it would be flatter than one dot of the picture, and come and go.
    const long = Math.max(1, (LEAST_TALL * Math.hypot(level, dy)) / Math.max(0.1, dy));
    oval(spot, [dx / level, dz / level], [width * Math.min(8, long), width], dark * far, 0, 1);
  };

  // Three calls the scene hook after updating all world matrices and before
  // uploading dynamic geometry. This also covers the second camera and seeks.
  const previous = scene.onBeforeRender;
  const update: typeof previous = function (...args) {
    previous.apply(scene, args);
    count = 0;
    if (args[2]) eye.setFromMatrixPosition(args[2].matrixWorld);
    for (const root of scene.children) {
      if (root.visible) contactSources.get(root)?.(span, cast);
    }
    mesh.visible = count > 0;
    geometry.setDrawRange(0, count * 6);
    if (!count) return;
    for (const attribute of [position, strength]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * 4 * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  };
  scene.onBeforeRender = update;
  return {
    mesh,
    dispose: () => {
      if (scene.onBeforeRender === update) scene.onBeforeRender = previous;
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
};

export function contactMaterial() {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetUnits: -1,
    lights: true,
    uniforms: { ...UniformsUtils.clone(UniformsLib.lights), toPage: { value: false } },
    // `strength` is how dark it is, how far in its edge begins, and whether the main light casts it; below 0
    // it lies on grass.
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>
      attribute vec3 strength;
      varying vec2 spot;
      varying vec3 look;
      void main() {
        spot = uv;
        look = strength;
        vec3 transformedNormal = normalMatrix * vec3(0.0, 1.0, 0.0);
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vec4 seen = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * seen;
        if (strength.z < 0.0) {
          seen.xyz -= normalize(seen.xyz) * ${OVER_BLADES};
          vec4 nearer = projectionMatrix * seen;
          gl_Position.z = nearer.z / nearer.w * gl_Position.w;
        }
        #include <shadowmap_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      uniform bool toPage;
      varying vec2 spot;
      varying vec3 look;
      void main() {
        float out2 = dot(spot, spot);
        float soft = max(0.0, 1.0 - out2);
        float shade = look.y > 0.0 ? 1.0 - smoothstep(look.y, 1.0, sqrt(out2)) : soft * soft;
        if (look.z > 0.0) shade *= getShadowMask();
        float dark = look.x * shade;
        // On the page itself half as much is not half as bright.
        if (toPage && look.z > 0.0) dark = 1.0 - pow(1.0 - dark, 1.0 / 2.2);
        gl_FragColor = vec4(0.0, 0.0, 0.0, dark);
      }`,
  });
  material.onBeforeRender = (renderer) => {
    material.uniforms.toPage!.value = renderer.getRenderTarget() === null;
    material.uniformsNeedUpdate = true;
  };
  return material;
}
