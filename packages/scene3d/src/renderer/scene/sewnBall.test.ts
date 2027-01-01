import { describe, expect, it } from "vitest";

import { sewnBall } from "./sewnBall";

describe("the node baseball", () => {
  it("feeds one local shutter vector into colour, normals, roughness and glow", () => {
    const material = sewnBall();
    const spare = sewnBall();
    const shutter = material.userData.smear.value;
    expect(shutter).not.toBe(spare.userData.smear.value);
    for (const output of [
      material.colorNode,
      material.normalNode,
      material.roughnessNode,
      material.emissiveNode,
    ]) {
      let linked = false;
      output?.traverse((node) => {
        if ("isUniformNode" in node && "value" in node && node.value === shutter) linked = true;
      });
      expect(linked).toBe(true);
    }
    material.dispose();
    spare.dispose();
  });
});
