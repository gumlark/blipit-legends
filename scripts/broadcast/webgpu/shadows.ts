import { BAG_HALF, FIRST } from "@blipit/scene3d/field/geometry";
import {
  contactMaterial,
  createContactLayer,
  projectContact,
} from "@blipit/scene3d/renderer/scene/contactShadows";
import { contactSources, type Span } from "@blipit/scene3d/renderer/scene/contactSources";
import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  type Material,
  Mesh,
  type Scene,
} from "three";

import { onBag } from "./contact.mjs";
import { bagX } from "./fixture";

const top = () => 0.064;
const corners = [
  [-1, -1],
  [-1, 1],
  [1, 1],
  [1, -1],
];

// Use the game batch under the opaque bag. Only the raised, clipped patches
// need a second draw. Their interpolated UVs retain the same radial falloff.
export function contacts(scene: Scene, makeMaterial: () => Material = contactMaterial) {
  const ground = createContactLayer(scene, makeMaterial());
  scene.add(ground.mesh);
  // The intersection of two quads has at most eight vertices (six triangles).
  const vertices = 24 * 6 * 3;
  const attribute = (size: number) =>
    new BufferAttribute(new Float32Array(vertices * size), size).setUsage(DynamicDrawUsage);
  const position = attribute(3),
    uv = attribute(2),
    strength = attribute(1);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("strength", strength);
  const material = makeMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  let count = 0;
  const add: Parameters<typeof projectContact>[4] = (x, z, ux, uz, along, across, power) => {
    const dx = x - bagX;
    const dz = z - FIRST[1];
    if (Math.hypot(dx, dz) > Math.SQRT2 * BAG_HALF + Math.hypot(along, across)) return;
    const quad = corners.map(([u, v]) => ({
      x: dx + u * along * ux - v * across * uz,
      z: dz + u * along * uz + v * across * ux,
      u,
      v,
    }));
    const points = onBag(quad, BAG_HALF);
    for (let i = 2; i < points.length; i++) {
      if (count + 3 > vertices) throw Error("Too many first-base contact patches");
      for (const p of [points[0], points[i - 1], points[i]]) {
        position.setXYZ(count, bagX + p.x, top() + 0.002, FIRST[1] + p.z);
        uv.setXY(count, p.u, p.v);
        strength.setX(count++, power);
      }
    }
  };
  const span: Span = (a, b, width) => {
    if (Math.max(a.y, b.y) >= top() - 0.005) projectContact(a, b, width, top, add);
  };
  return {
    ranges() {
      return {
        groundIndices: { ...ground.mesh.geometry.drawRange, visible: ground.mesh.visible },
        bagVertices: { ...mesh.geometry.drawRange, visible: mesh.visible },
      };
    },
    hide() {
      mesh.visible = ground.mesh.visible = false;
    },
    update() {
      scene.updateMatrixWorld(true);
      count = 0;
      for (const root of scene.children) if (root.visible) contactSources.get(root)?.(span);
      mesh.visible = count > 0;
      geometry.setDrawRange(0, count);
      if (count) position.needsUpdate = uv.needsUpdate = strength.needsUpdate = true;
    },
    dispose() {
      ground.dispose();
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
