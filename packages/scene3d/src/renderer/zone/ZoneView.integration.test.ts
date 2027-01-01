import { type Mesh, Scene, type WebGLRenderer } from "three";
import { expect, it } from "vitest";

import { ZoneView } from "./ZoneView";
import { pitch, setUp } from "./ZoneView.testHelper";

it("uses the same pitch ribbon on the node path and restores state after a device fault", async () => {
  const { zoneNodes } = await import("./zoneNodes");
  const { camera, renderer, trail, draw, view: reference } = setUp();
  draw(2.2, null);
  const scene = new Scene();
  const view = new ZoneView(scene, { strike: "#ffcb66", ball: "#44cc88" }, zoneNodes);
  const group = scene.children[0];
  const mesh = group.children[1] as Mesh;
  renderer.render = () => {
    throw new Error("lost");
  };
  try {
    expect(() =>
      view.draw(renderer as unknown as WebGLRenderer, camera, {
        pitch,
        opacity: 0.5,
        head: 2.2,
        verdict: null,
      }),
    ).toThrow("lost");
    expect(group.visible).toBe(false);
    expect(renderer.autoClear).toBe(true);
    expect(mesh.material).toMatchObject({ isNodeMaterial: true, depthWrite: false });
    expect(mesh.geometry.attributes.position.array).toEqual(
      trail.geometry.attributes.position.array,
    );
  } finally {
    view.dispose();
    reference.dispose();
  }
  expect(scene.children).toHaveLength(0);
});
