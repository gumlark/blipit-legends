import type { InstancedBufferGeometry, WebGLRenderer } from "three";
import { PerspectiveCamera, Vector2 } from "three";
import { describe, expect, it } from "vitest";

import { createCrumbs } from "./crumbs";
import { LAWNS } from "./turf";

/** How many cells each level draws, on a 720 line picture from that height, looking down the field. */
const drawn = (up: number, fov: number, look = LAWNS.medium) => {
  const crumbs = createCrumbs({}, look, { value: 0 });
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.1, 900);
  camera.position.set(8, up, -28);
  camera.lookAt(8, 0, -32);
  camera.updateMatrixWorld();
  const renderer = {
    getRenderTarget: () => null,
    getDrawingBufferSize: (size: Vector2) => size.set(1280, 720),
  } as unknown as WebGLRenderer;
  crumbs.place.call(crumbs.meshes[0]!, renderer, null!, camera, null!, null!, null!);
  const geometries = crumbs.meshes.map(({ geometry }) => geometry as InstancedBufferGeometry);
  const counts = geometries.map(({ instanceCount }) => instanceCount);
  const triangles = geometries.reduce((sum, g) => sum + (g.getAttribute("position").count / 3) * g.instanceCount, 0); // prettier-ignore
  crumbs.dispose();
  return { counts, triangles };
};

describe("loose dirt", () => {
  it("lies only where a grain can be told from the next", () => {
    const [near, far] = [drawn(0.4, 40), drawn(30, 40)];
    expect(near.counts.every((count) => count > 500)).toBe(true);
    expect(far.counts).toEqual([0, 0]);
  });

  it("costs no more triangles than a part of the lawn does", () => {
    for (const look of Object.values(LAWNS))
      expect(drawn(0.4, 40, look).triangles).toBeLessThan(look.tufts * 2 * 15 + 1);
  });
});
