import { Scene, Texture } from "three";
import { expect, it } from "vitest";

import { createParkLights } from "./parkLights";
import { environment } from "./probe";
import { ATMOSPHERES } from "./sky";
import { weathered } from "./weather";

it("keeps weather-adjusted ambient light through capture and later changes", () => {
  const scene = new Scene();
  const rig = createParkLights(scene, "high", ATMOSPHERES.day);
  const probe = environment(scene, () => {
    const texture = new Texture();
    return { texture, dispose: () => texture.dispose() };
  });
  const cloud = weathered(ATMOSPHERES.day, {
    temperatureF: 60,
    wetness: 0.8,
    windMph: 5,
    windTowardDeg: 0,
  });
  try {
    rig.light(cloud);
    expect(cloud.environment).not.toBe(ATMOSPHERES.day.environment);
    probe.settle("day", rig.ambient);
    expect(scene.environmentIntensity).toBeCloseTo(cloud.environment);
    rig.light(ATMOSPHERES.day);
    expect(scene.environmentIntensity).toBeCloseTo(ATMOSPHERES.day.environment);
  } finally {
    probe.dispose();
    rig.key.dispose();
  }
});
