import type { Node } from "three/webgpu";

/** Follow just the selected material output, without compiling or drawing a scene. */
export function inputsOf(output: Node | null) {
  const inputs = new Set<unknown>();
  output?.traverse((node) => {
    inputs.add(node);
    if ("value" in node) inputs.add(node.value);
    if ("object" in node) inputs.add(node.object);
  });
  return inputs;
}
