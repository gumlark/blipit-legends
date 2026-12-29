import { BAG_HALF, FIRST } from "@blipit/scene3d/field/geometry";
import { createContactLayer } from "@blipit/scene3d/renderer/scene/contactShadows";
import { contactSources } from "@blipit/scene3d/renderer/scene/contactSources";
import { onBag } from "../webgpu/contact.mjs";
import { bagX } from "../webgpu/fixture";

// 16 strengths of the broadcast shader's squared radial falloff.
export async function falloff() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(1024, 64);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 1024; x++) {
      const u = ((x % 64) + 0.5) / 32 - 1,
        v = (y + 0.5) / 32 - 1;
      image.data[4 * (y * 1024 + x) + 3] = Math.round(
        ((255 * Math.floor(x / 64)) / 15) * Math.max(0, 1 - u * u - v * v) ** 2,
      );
    }
  ctx.putImageData(image, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve));
  return new Uint8Array(await blob.arrayBuffer());
}

export function contacts(scene) {
  const { mesh } = createContactLayer(scene);
  scene.add(mesh);
  const {
    index,
    attributes: { position, uv, strength },
  } = mesh.geometry;
  const data = new Float32Array(24 * 8 * 3 * 5);
  let count = 0;
  function vertex(x, y, z, u, v, power) {
    const slot = Math.round((15 * power) / 0.28);
    data.set([x, y, z, (slot + 0.5 + 0.5 * u) / 16, 0.5 + 0.5 * v], count);
    count += 5;
  }
  // projectContact is private at the pilot base. Evaluate the identical end
  // falloff on the raised plane before clipping against the bag diamond.
  function raised(a, b, width) {
    if (Math.max(a.y, b.y) < 0.064 - 0.005) return;
    const ga = Math.max(0, a.y - 0.064),
      gb = Math.max(0, b.y - 0.064);
    const gap = Math.min(ga, gb),
      reach = Math.min(0.24, width * 1.6);
    if (gap >= reach) return;
    const portion = Math.max(0, (reach - Math.max(ga, gb)) / (reach - gap));
    const mid = ga <= gb ? portion / 2 : 1 - portion / 2;
    const dx = b.x - a.x,
      dz = b.z - a.z,
      length = Math.hypot(dx, dz);
    const x = a.x + dx * mid - bagX,
      z = a.z + dz * mid - FIRST[1];
    const ux = length ? dx / length : 1,
      uz = length ? dz / length : 0;
    const across = width + 0.25 * gap,
      along = across + (length * portion) / 2;
    if (Math.hypot(x, z) > Math.SQRT2 * BAG_HALF + Math.hypot(along, across)) return;
    const quad = [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [1, -1],
    ].map(([u, v]) => ({
      u,
      v,
      x: x + u * along * ux - v * across * uz,
      z: z + u * along * uz + v * across * ux,
    }));
    const points = onBag(quad, BAG_HALF);
    for (let i = 2; i < points.length; i++)
      for (const p of [points[0], points[i - 1], points[i]])
        vertex(bagX + p.x, 0.066, FIRST[1] + p.z, p.u, p.v, 0.28 * (1 - gap / reach) ** 2);
  }
  return () => {
    scene.updateMatrixWorld(true);
    scene.onBeforeRender();
    count = 0;
    for (let i = 0; i < mesh.geometry.drawRange.count; i++) {
      const j = index.getX(i);
      vertex(
        position.getX(j),
        position.getY(j),
        position.getZ(j),
        uv.getX(j),
        uv.getY(j),
        strength.getX(j),
      );
    }
    for (const root of scene.children) if (root.visible) contactSources.get(root)?.(raised);
    return data.subarray(0, count);
  };
}
