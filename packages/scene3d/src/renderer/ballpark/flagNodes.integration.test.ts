import { Texture, Vector2 } from "three";
import { expect, it } from "vitest";

import { flagNodes } from "./flagNodes";
import { inputsOf } from "./materialInputs.testHelper";

it("moves the folds and their shading with the same wind and clock", () => {
  const wind = { value: new Vector2(1, 0) };
  const fly = { value: 0.7 };
  const beat = { value: 1 };
  const map = new Texture();
  const cloth = flagNodes({ map, wind, fly, beat });
  try {
    for (const output of [cloth.positionNode, cloth.normalNode]) {
      const inputs = inputsOf(output);
      for (const live of [wind, fly, beat]) expect(inputs.has(live)).toBe(true);
      expect(inputs.has(map)).toBe(false);
    }
    const dye = inputsOf(cloth.colorNode);
    expect(dye.has(map)).toBe(true);
    expect(dye.has(beat)).toBe(false);
  } finally {
    cloth.dispose();
    map.dispose();
  }
});
