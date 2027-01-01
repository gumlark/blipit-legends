import {
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  WebGLCoordinateSystem,
  WebGPUCoordinateSystem,
} from "three";
import { describe, expect, it } from "vitest";

import { SHADOW_DEPTH } from "../ballShade";
import { eveningAt, NIGHTFALL } from "./evening";
import { createParkLights } from "./parkLights";
import { ATMOSPHERES } from "./sky";

describe.each(["day", "sunset", "night"] as const)("shared park lights at %s", (time) => {
  const sky = ATMOSPHERES[time];

  it.each(["low", "medium", "high", "ultra"] as const)(
    "fits the same field with either clip space at %s quality",
    (quality) => {
      const gl = createParkLights(new Scene(), quality, sky, time === "sunset");
      const gpu = createParkLights(new Scene(), quality, sky, time === "sunset");
      expect(gl.key.shadow).not.toBe(gpu.key.shadow);
      const size = { low: 1024, medium: 2048, high: 2048, ultra: 4096 }[quality];
      expect(gpu.key.shadow.mapSize.toArray()).toEqual([size, size]);
      const night = time === "night";
      const banks = gpu.group.children.filter((o) => o.type === "DirectionalLight");
      const fill = time !== "day" && quality !== "low" ? 2 : 0;
      expect(banks).toHaveLength(1 + fill + Number(time === "sunset"));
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
        expect(gpu.key.shadow.camera.far).toBe(SHADOW_DEPTH);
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

it.each(["low", "high"] as const)(
  "lights sundown and rewinds to daylight without replacing any lamps at %s",
  (quality) => {
    const scene = new Scene();
    const rig = createParkLights(scene, quality, ATMOSPHERES.sunset, true);
    const lamps = rig.group.children.filter((item) => item instanceof DirectionalLight);
    const first = lamps.map((lamp) => lamp.intensity);
    for (const played of [4, 8, NIGHTFALL, 0]) {
      const { atmosphere } = eveningAt(played);
      rig.light(atmosphere);
      const banks = quality === "low" ? [] : [1.5 * atmosphere.banks, 0.55 * atmosphere.banks];
      expect(lamps.map((lamp) => lamp.intensity)).toEqual([
        atmosphere.sunPower,
        ...banks,
        atmosphere.haze,
      ]);
      expect(rig.key.shadow.radius).toBeCloseTo(1 + 0.8 * atmosphere.night);
      expect(scene.environmentIntensity).toBeCloseTo(
        atmosphere.environment * (quality === "low" ? 1 + 0.7 * atmosphere.banks : 1),
      );
      if (played === 8) {
        expect(rig.key.intensity).toBe(0);
        expect(lamps.at(-1)!.intensity).toBeGreaterThan(0);
        expect(rig.direct).toBe(0);
        expect(rig.shade).toBe(0);
      }
    }
    expect(lamps.map((lamp) => lamp.intensity)).toEqual(first);
    rig.key.dispose();
  },
);
