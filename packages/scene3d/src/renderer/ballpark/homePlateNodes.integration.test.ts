import type { Vector2 } from "three";
import { expect, it } from "vitest";

import { createHomePlate } from "./homePlate";
import { homePlateNodes } from "./homePlateNodes";

it("drives the native dirt and brush uniforms on the same plate across seeks", () => {
  const states: Vector2[] = [];
  const home = createHomePlate((state, half) => {
    const material = homePlateNodes(state, half);
    material.colorNode?.traverse((node) => {
      if ("value" in node && node.value === state) states.push(state);
    });
    return material;
  });
  try {
    expect(states.length).toBeGreaterThan(0);
    home.show(0.4, 0.65);
    expect(states[0].toArray()).toEqual([0.4, 0.65]);
    home.show(0.4, 1);
    expect(states[0].toArray()).toEqual([0, 0]);
    home.show(0.4);
    expect(states[0].toArray()).toEqual([0.4, 0]);
  } finally {
    home.dispose();
  }
});
