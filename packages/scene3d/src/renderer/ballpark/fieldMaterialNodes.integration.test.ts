import { DataTexture, Texture, Vector3, Vector4 } from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { expect, it, vi } from "vitest";

import { inputsOf } from "./materialInputs.testHelper";
import { fieldNodes } from "./previewNodes";

it.each(["stripes", "checker", "diamond"] as const)(
  "keeps field wear and logos out of the bullpen with %s mowing",
  (mowing) => {
    const detail = new Texture();
    const pictures = { grass: new Texture(), clay: new Texture(), logos: new Texture() };
    const wall = { texture: new DataTexture(), frame: new Vector4() };
    const wearMap = new DataTexture();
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
        wearMap: { value: wearMap },
        wearArea: { value: new Vector4() },
        wearDull: { value: 0 },
      },
      paint: vi.fn(),
      dispose: vi.fn(),
    };
    for (const bullpen of [false, true]) {
      const surface = fieldNodes(detail, pictures, wall, design, {
        bumps: !bullpen,
        bullpen,
        care,
        wetness: { value: 0 },
        worn,
        turf: { value: 0 },
        look: false,
      }) as MeshStandardNodeMaterial;
      try {
        const dye = inputsOf(surface.colorNode);
        for (const texture of [detail, pictures.grass, pictures.clay]) {
          expect(dye.has(texture)).toBe(true);
        }
        const fieldOnly = [pictures.logos, wearMap, care.careBoxes.value, care.careWater.value];
        for (const input of fieldOnly) {
          expect(dye.has(input)).toBe(!bullpen);
        }
        expect(inputsOf(surface.roughnessNode).has(wall.texture)).toBe(!bullpen);
        expect(inputsOf(surface.normalNode).has(pictures.grass)).toBe(!bullpen);
      } finally {
        surface.dispose();
      }
    }
    for (const t of [detail, ...Object.values(pictures), wall.texture, wearMap]) t.dispose();
  },
);
