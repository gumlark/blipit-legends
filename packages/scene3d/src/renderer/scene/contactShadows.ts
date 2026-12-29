import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  type Material,
  Mesh,
  type Scene,
  ShaderMaterial,
  type Vector3,
} from "three";

import { groundHeight } from "../../field/ground";
import { contactSources, type Span } from "./contactSources";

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

export const contactMaterial = () =>
  new ShaderMaterial({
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

type Patch = (
  x: number,
  z: number,
  ux: number,
  uz: number,
  along: number,
  across: number,
  power: number,
) => void;

/** Project a span onto a receiver, without retaining the source's scratch vectors. */
export function projectContact(
  a: Vector3,
  b: Vector3,
  width: number,
  height: (x: number, z: number) => number,
  emit: Patch,
) {
  // Fade each end independently. A raised heel leaves only the toe and a
  // nearly vertical bat leaves a small darkening under its lower end.
  const reach = Math.min(0.24, width * 1.6);
  const ga = Math.max(0, a.y - height(a.x, a.z));
  const gb = a === b ? ga : Math.max(0, b.y - height(b.x, b.z));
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
  emit(x, z, ux, uz, along, across, 0.28 * close * close);
}

/** The directional map supplies the long cast shadow. This soft darkening
 * is only the missing ambient light close to the turf. Use the same batch
 * in daylight, under the floodlights and on the lowest mobile setting. */
export const createContactLayer = (scene: Scene, material: Material = contactMaterial()) => {
  const geometry = geometryFor();
  const position = new BufferAttribute(new Float32Array(LIMIT * 12), 3).setUsage(DynamicDrawUsage);
  const strength = new BufferAttribute(new Float32Array(LIMIT * 4), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("strength", strength);
  const mesh = new Mesh(geometry, material);
  mesh.name = "field-contact";
  mesh.frustumCulled = false;
  mesh.visible = false;
  let count = 0;
  const write: Patch = (x, z, ux, uz, along, across, power) => {
    for (let i = 0; i < 4; i++) {
      const [u, v] = corners[i];
      const px = x + u * along * ux - v * across * uz;
      const pz = z + u * along * uz + v * across * ux;
      position.setXYZ(count * 4 + i, px, groundHeight(px, pz) + 0.002, pz);
      strength.setX(count * 4 + i, power);
    }
    count++;
  };
  const span: Span = (a, b, width) => {
    if (count < LIMIT) projectContact(a, b, width, groundHeight, write);
  };

  // Three calls the scene hook after updating all world matrices and before
  // uploading dynamic geometry. This also covers the second camera and seeks.
  const previous = scene.onBeforeRender;
  const update: typeof previous = function (...args) {
    previous.apply(scene, args);
    count = 0;
    for (const root of scene.children) {
      if (root.visible) contactSources.get(root)?.(span);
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
