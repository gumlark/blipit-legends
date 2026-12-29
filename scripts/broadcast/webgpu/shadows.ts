import { BAG_HALF, FIRST } from "@blipit/scene3d/field/geometry";
import { contactSources, type Span } from "@blipit/scene3d/renderer/scene/contactSources";
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  type Scene,
} from "three";
import { onBag } from "./contact.mjs";
import { bagX } from "./fixture";

// Ground shadows pass under the opaque bag. The raised copy is clipped to the
// bag itself, including when only one corner of a shoe overlaps the top.
export function contacts(scene: Scene) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "black");
  fade.addColorStop(1, "transparent");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const map = new CanvasTexture(canvas);
  // Each source needs two triangles on the ground and at most six on the bag.
  const vertices = 24 * 8 * 3;
  const attribute = (size: number) =>
    new BufferAttribute(new Float32Array(vertices * size), size).setUsage(DynamicDrawUsage);
  const position = attribute(3),
    uv = attribute(2),
    color = attribute(4);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("color", color);
  const material = new MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    side: DoubleSide,
  });
  material.forceSinglePass = true;
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  let count = 0;
  function add(points: ReturnType<typeof onBag>, height: number, strength: number) {
    for (let i = 2; i < points.length; i++)
      for (const p of [points[0], points[i - 1], points[i]]) {
        position.setXYZ(count, bagX + p.x, height + 0.002, FIRST[1] + p.z);
        uv.setXY(count, p.u, p.v);
        color.setXYZW(count++, 1, 1, 1, strength);
      }
  }
  const span: Span = (a, b, radius) => {
    const low = Math.min(a.y, b.y);
    if (low >= radius + 0.064) return;
    const x = (a.x + b.x) / 2 - bagX,
      z = (a.z + b.z) / 2 - FIRST[1];
    const dx = b.x - a.x,
      dz = b.z - a.z,
      length = Math.hypot(dx, dz);
    const cos = length ? dx / length : 1,
      sin = length ? dz / length : 0;
    const quad = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ].map(([u, v]) => {
      const along = (u - 0.5) * (2 * radius + length),
        across = (v - 0.5) * 2 * radius;
      return { x: x + cos * along - sin * across, z: z + sin * along + cos * across, u, v };
    });
    const strength = (y: number) => 0.42 * (1 - Math.max(0, low - y) / radius) ** 2;
    if (low < radius) add(quad, 0, strength(0));
    if (
      Math.max(a.y, b.y) >= 0.064 - 0.005 &&
      Math.abs(x) + Math.abs(z) <= Math.SQRT2 * (BAG_HALF + 2 * radius + length)
    )
      add(onBag(quad, BAG_HALF), 0.064, strength(0.064));
  };
  return {
    hide() {
      mesh.visible = false;
    },
    update() {
      scene.updateMatrixWorld(true);
      count = 0;
      for (const root of scene.children) if (root.visible) contactSources.get(root)?.(span);
      mesh.visible = count > 0;
      geometry.setDrawRange(0, count);
      if (count) position.needsUpdate = uv.needsUpdate = color.needsUpdate = true;
    },
    dispose() {
      map.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
