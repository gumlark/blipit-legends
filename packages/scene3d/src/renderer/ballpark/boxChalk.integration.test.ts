import { Vector3 } from "three";
import { uniform, vec2 } from "three/tsl";
import { expect, it } from "vitest";

import { chalkedBox } from "./previewNodes";

it("uses both box progress channels and leaves the running lane out of the stencil", () => {
  const boxes = uniform(new Vector3(0, 2, 14));
  const channels = new Set<string>();
  chalkedBox(vec2(1.5, 0.3), boxes).traverse((node) => {
    if (
      "node" in node &&
      node.node === boxes &&
      "components" in node &&
      typeof node.components === "string"
    )
      channels.add(node.components);
  });
  expect(channels).toEqual(new Set(["x", "y"]));
});
