import { type DataTexture, Vector3, Vector4 } from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { expect, it, vi } from "vitest";

import { inputsOf, textureToken, updatesOf } from "./nodeDoubles.testHelper";
import { fieldNodes } from "./previewNodes";

vi.mock("three/tsl", async () => (await import("./nodeDoubles.testHelper")).tsl);
vi.mock("three/webgpu", async () => (await import("./nodeDoubles.testHelper")).webgpu);

it.each(["stripes", "checker", "diamond"] as const)(
  "takes fresh rain on each draw without carrying the grounds crew into the %s bullpen",
  (mowing) => {
    const detail = textureToken();
    const photos = { grass: textureToken(), clay: textureToken(), logos: textureToken() };
    const wall = { texture: textureToken<DataTexture>(), frame: new Vector4() };
    const design = {
      name: "Park",
      seed: 1,
      seat: "",
      steel: "",
      brick: "",
      wall: "",
      concrete: "",
      roof: "",
      mowing,
    };
    const care = {
      careWorn: { value: new Vector4() },
      careSwept: { value: [] },
      careWater: { value: new Vector3() },
      careBoxes: { value: new Vector3() },
    };
    const worn = {
      uniforms: {
        wearMap: { value: textureToken<DataTexture>() },
        wearArea: { value: new Vector4() },
        wearDull: { value: 0 },
      },
      paint: vi.fn(),
      dispose: vi.fn(),
    };
    const wetness = { value: 0 };
    for (const bullpen of [true, false]) {
      const build = (bumps: boolean) =>
        fieldNodes(detail, photos, wall, design, {
          bumps,
          bullpen,
          care,
          wetness,
          worn,
          turf: { value: 0 },
          look: false,
        }) as MeshStandardNodeMaterial;
      const flat = build(false);
      const raised = build(true);
      expect(flat.normalNode).toBeFalsy();
      expect(inputsOf(raised.normalNode).has(photos.clay)).toBe(true);
      const dye = inputsOf(flat.colorNode);
      expect(dye.has("dirt")).toBe(bullpen);
      expect(dye.has(care.careWorn.value)).toBe(!bullpen);
      expect(dye.has(worn.uniforms.wearArea.value)).toBe(!bullpen);
      expect(inputsOf(flat.roughnessNode).has(wall.frame)).toBe(!bullpen);
      for (const rain of [0, 0.8, 0.1]) {
        wetness.value = rain;
        expect(updatesOf(flat.colorNode)).toEqual([rain]);
        expect(updatesOf(raised.colorNode)).toEqual([rain]);
      }
    }
    expect(worn.paint).not.toHaveBeenCalled();
  },
);
