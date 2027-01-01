import { output } from "three/tsl";
import { expect, it } from "vitest";

import { contactNodes } from "./contactNodes";

it("subtracts the native shadow mask only for a projected patch", () => {
  const material = contactNodes();
  try {
    expect(material.isShadowNodeMaterial).toBe(true);
    expect(material.lights).toBe(true);
    const graph = new Set<unknown>();
    material.outputNode?.traverse((node) => graph.add(node));
    expect(graph.has(output)).toBe(true);
    expect(graph.has(material.opacityNode)).toBe(true);
    // Only the cast selector uses the third component of strength.
    expect([...graph]).toContainEqual(expect.objectContaining({ components: "z" }));
  } finally {
    material.dispose();
  }
});
