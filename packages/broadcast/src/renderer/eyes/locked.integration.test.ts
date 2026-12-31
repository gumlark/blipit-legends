import { FreeCamera } from "@blipit/scene3d/renderer/cameras/FreeCamera";
import { EyesView } from "@blipit/scene3d/renderer/eyes/EyesView";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { handPitch } from "../../testing/handPlays.testHelper";
import { buildPlayScript } from "../../timeline/buildScript";
import { tryEverything } from "./tries.testHelper";

/** The free camera is steered by Three.js, on the same canvas. The rest is in `locked.test.ts`. */
const STEP = 1 / 10;

it("keeps nothing of a free camera in somebody's eyes", () => {
  const hit = buildPlayScript(handPitch({ result: "single" }), {
    stage: null,
    pacing: "realistic",
  });
  const film = (meanwhile: (camera: PerspectiveCamera, canvas: HTMLCanvasElement) => void) => {
    const camera = new PerspectiveCamera(30, 0.8, 0.3, 900);
    const canvas = document.createElement("canvas");
    canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
    // The browser stand-in gives it no size, and the free camera divides by it.
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
    for (const side of ["clientWidth", "clientHeight"])
      Object.defineProperty(canvas, side, { value: 400 });
    meanwhile(camera, canvas);
    const view = new EyesView(camera, canvas);
    view.choose({ kind: "role", role: "SS" });
    return Array.from({ length: 80 }, (_, i) => {
      view.setActive(true);
      view.update({ script: hit, time: contactOf(hit) - 1.5 + i * STEP }, STEP);
      camera.updateMatrixWorld();
      const to = camera.getWorldDirection(new Vector3());
      return [...camera.position.toArray(), ...to.toArray(), camera.fov];
    });
  };
  const steered = film((camera, canvas) => {
    const free = new FreeCamera(camera, canvas);
    const start = camera.position.clone();
    tryEverything(canvas);
    free.update([]);
    expect(camera.position.distanceTo(start)).toBeGreaterThan(0.1);
    free.dispose();
  });
  const fresh = film(() => {});
  steered.forEach((picture, i) =>
    picture.forEach((value, k) => expect(value).toBeCloseTo(fresh[i]![k]!, 6)),
  );
});
