import { PerspectiveCamera, WebGLCoordinateSystem, WebGPUCoordinateSystem } from "three";
import { describe, expect, it } from "vitest";

import { createParkLights } from "./parkLights";
import { ATMOSPHERES } from "./sky";

describe.each(["day", "sunset", "night"] as const)("shared park lights at %s", (time) => {
  const sky = ATMOSPHERES[time];

  it.each(["low", "medium", "high", "ultra"] as const)(
    "fits the same field with either clip space at %s quality",
    (quality) => {
      const gl = createParkLights(quality, sky);
      const gpu = createParkLights(quality, sky);
      expect(gl.key.shadow).not.toBe(gpu.key.shadow);
      const size = { low: 1024, medium: 2048, high: 2048, ultra: 4096 }[quality];
      expect(gpu.key.shadow.mapSize.toArray()).toEqual([size, size]);
      const night = time === "night";
      const banks = gpu.group.children.filter((o) => o.type === "DirectionalLight");
      expect(banks).toHaveLength(night && quality !== "low" ? 3 : 1);
      expect(gpu.ambient).toBeCloseTo(sky.environment * (night && quality === "low" ? 1.7 : 1));
      const camera = new PerspectiveCamera(27, 16 / 9, 0.05, 200);
      // Exercise a lens change and a return to the original camera with the same light rigs.
      let first = 0;
      for (const [i, height] of [1.6, 64, 1.6].entries()) {
        camera.position.set(23, height, -14);
        camera.lookAt(19, 0.85, -19);
        camera.updateMatrixWorld();
        camera.coordinateSystem = WebGLCoordinateSystem;
        camera.updateProjectionMatrix();
        gl.update(camera);
        camera.coordinateSystem = WebGPUCoordinateSystem;
        camera.updateProjectionMatrix();
        gpu.update(camera);
        const radius = gpu.key.shadow.camera.right;
        expect(radius).toBe(gl.key.shadow.camera.right);
        expect(gpu.key.target.position.distanceTo(gl.key.target.position)).toBeLessThan(1e-6);
        expect(gpu.key.position.distanceTo(gl.key.position)).toBeLessThan(1e-6);
        if (i === 0) first = radius;
        if (i === 1) expect(radius).toBeGreaterThan(first);
        if (i === 2) expect(radius).toBe(first);
      }
      gl.key.dispose();
      gpu.key.dispose();
    },
  );
});
