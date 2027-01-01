import { DataArrayTexture, DoubleSide, Texture } from "three";
import { materialColor } from "three/tsl";
import { expect, it } from "vitest";

import { inputsOf } from "./materialInputs.testHelper";
import { stadiumNodes } from "./stadiumNodes";

it("keeps the skyline tint and window power live on different outputs", () => {
  const windows = { value: 0 };
  const facades = new DataArrayTexture();
  const city = stadiumNodes.city(facades, windows);
  const dye = inputsOf(city.colorNode);
  const emission = inputsOf(city.emissiveNode);
  expect(dye.has(materialColor)).toBe(true);
  expect(dye.has(windows)).toBe(false);
  expect(emission.has(windows)).toBe(true);
  expect(emission.has(facades)).toBe(true);
  city.dispose();
  facades.dispose();
});

it("reads the live room brightness behind the stadium glass", () => {
  const rooms = { value: 0.1 };
  const glass = stadiumNodes.glass(rooms);
  expect(inputsOf(glass.emissiveNode).has(rooms)).toBe(true);
  glass.dispose();
});

it("relights leaves while keeping their cutout independent of the tint", () => {
  const detail = new Texture();
  const trees = stadiumNodes.trees(detail);
  expect(inputsOf(trees.colorNode).has(materialColor)).toBe(true);
  expect(inputsOf(trees.opacityNode).has(materialColor)).toBe(false);
  expect(inputsOf(trees.opacityNode).has(detail)).toBe(true);
  expect(trees.alphaTest).toBe(0.5);
  trees.dispose();
  detail.dispose();
});

it("uses the concrete photo only on surfaces that supply it", () => {
  const detail = new Texture();
  const photo = new Texture();
  const options = { roughness: 0.8, metalness: 0.2, wear: 1, side: DoubleSide } as const;
  for (const concrete of [photo, null]) {
    const surface = stadiumNodes.surface(detail, options, concrete);
    const dye = inputsOf(surface.colorNode);
    expect(dye.has(detail)).toBe(true);
    expect(dye.has(photo)).toBe(!!concrete);
    expect(surface.side).toBe(DoubleSide);
    expect(surface.roughness).toBe(0.8);
    expect(surface.metalness).toBe(0.2);
    surface.dispose();
  }
  detail.dispose();
  photo.dispose();
});
