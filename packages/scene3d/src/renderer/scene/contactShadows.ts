import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Mesh,
  type Scene,
  ShaderMaterial,
  Vector3,
} from "three";

import { groundHeight } from "../../field/ground";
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

const OVERHEAD = new Vector3(0, 1, 0);
/** How dark the ball's own shadow is in its middle, and metres up at which half of that is left. */
const BALL_SHADOW = { dark: 0.7, half: 8 };
/** The least height of its picture, as a share of its width. */
const LEAST_TALL = 0.35;

/** The directional map supplies the long cast shadow. This soft darkening
 * is only the missing ambient light close to the turf. Use the same batch
 * in daylight, under the floodlights and on the lowest mobile setting.
 *
 * In a wide shot one dot of that map is larger than the ball, so its cast shadow is drawn here too.
 * Without it nobody can tell how high the ball is. `toLight` points at the main light. */
export const createContactLayer = (scene: Scene, toLight: Vector3 = OVERHEAD) => {
  const geometry = geometryFor();
  const position = new BufferAttribute(new Float32Array(LIMIT * 12), 3).setUsage(DynamicDrawUsage);
  const strength = new BufferAttribute(new Float32Array(LIMIT * 4), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("strength", strength);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetUnits: -1,
    vertexShader: /* glsl */ `
      attribute float strength;
      varying vec3 patchData;
      void main() {
        patchData = vec3(uv, strength);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 patchData;
      void main() {
        float edge = max(0.0, 1.0 - dot(patchData.xy, patchData.xy));
        gl_FragColor = vec4(0., 0., 0., patchData.z * edge * edge);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "field-contact";
  mesh.frustumCulled = false;
  mesh.visible = false;
  let count = 0;
  /** One soft oval, `along` and `across` metres from its middle to its edges. */
  const oval = (
    [x, z]: readonly [number, number],
    [ux, uz]: readonly [number, number],
    [along, across]: readonly [number, number],
    dark: number,
  ) => {
    for (let i = 0; i < 4; i++) {
      const [u, v] = corners[i];
      const px = x + u * along * ux - v * across * uz;
      const pz = z + u * along * uz + v * across * ux;
      position.setXYZ(count * 4 + i, px, groundHeight(px, pz) + 0.002, pz);
      strength.setX(count * 4 + i, dark);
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
    oval([x, z], [ux, uz], [along, across], dark * close * close);
  };
  const eye = new Vector3();
  const cast: Cast = (underside, radius, share) => {
    if (count >= LIMIT) return;
    const { x, y, z } = underside;
    const up = Math.max(0, y - groundHeight(x, z));
    const away = (up + radius) / toLight.y;
    const spot = [x - toLight.x * away, z - toLight.z * away] as const;
    // The oval fades toward its edge, so it reaches out farther than the ball is wide.
    const width = 2.2 * radius;
    const [dx, dy, dz] = [spot[0] - eye.x, eye.y, spot[1] - eye.z];
    const level = Math.hypot(dx, dz) || 1;
    // Seen from low it would be flatter than one dot of the picture, and come and go.
    const long = Math.max(1, (LEAST_TALL * Math.hypot(level, dy)) / Math.max(0.1, dy));
    const dark = (BALL_SHADOW.dark * share) / (1 + up / BALL_SHADOW.half);
    oval(spot, [dx / level, dz / level], [width * Math.min(8, long), width], dark);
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
