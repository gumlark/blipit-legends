import { expect, it } from "vitest";

import { contactNodes } from "./contactNodes";

it("uses each patch's signed UVs and strength to shade the contact disc", () => {
  const material = contactNodes();
  try {
    const inputs = new Set<string>();
    material.opacityNode?.traverse((node) => {
      if ("getAttributeName" in node && typeof node.getAttributeName === "function")
        inputs.add(node.getAttributeName());
    });
    expect(inputs).toEqual(new Set(["uv", "strength"]));
  } finally {
    material.dispose();
  }
});
