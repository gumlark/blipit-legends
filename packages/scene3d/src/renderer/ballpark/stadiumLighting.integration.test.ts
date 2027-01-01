import { DataArrayTexture, Scene, Texture } from "three";
import { expect, it } from "vitest";

import { createParkLights } from "./parkLights";
import { environment } from "./probe";
import { ATMOSPHERES } from "./sky";
import { weathered } from "./weather";

it("reads the changing window and glass levels and the current tree and city colors", async () => {
  const { materialColor } = await import("three/tsl");
  const { stadiumNodes } = await import("./stadiumNodes");
  const windows = { value: 0 };
  const rooms = { value: 0.1 };
  const facades = new DataArrayTexture();
  const detail = new Texture();
  const city = stadiumNodes.city(facades, windows);
  const trees = stadiumNodes.trees(detail);
  const glass = stadiumNodes.glass(rooms);
  try {
    // Reuse the original graphs, as the game does when a replay returns to daylight.
    const inputs = (root: typeof city.emissiveNode) => {
      const found = new Set<unknown>();
      root?.traverse((node) => {
        found.add(node);
        if ("object" in node) found.add(node.object);
      });
      return found;
    };
    expect(inputs(city.colorNode).has(materialColor)).toBe(true);
    expect(inputs(trees.colorNode).has(materialColor)).toBe(true);
    expect(inputs(city.emissiveNode).has(windows)).toBe(true);
    expect(inputs(glass.emissiveNode).has(rooms)).toBe(true);
  } finally {
    for (const item of [city, trees, glass, facades, detail]) item.dispose();
  }
});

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
