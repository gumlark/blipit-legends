import { Group, Scene, Vector3 } from "three";
import { output } from "three/tsl";
import { expect, it } from "vitest";

import { contactNodes } from "./contactNodes";
import { contactMaterial, createContactLayer } from "./contactShadows";
import { contactSources } from "./contactSources";

it("uses the same signed UVs, opacity and contact positions on both paths", () => {
  const node = contactNodes();
  const point = new Vector3(19, 0, -19);
  const batches = [contactMaterial(), node].map((material) => {
    const scene = new Scene();
    const previous = scene.onBeforeRender;
    const layer = createContactLayer(scene, undefined, material);
    const root = new Group();
    contactSources.set(root, (write) => write(point, point, 0.1));
    scene.add(root, layer.mesh);
    Reflect.apply(scene.onBeforeRender, scene, []);
    expect(layer.mesh.visible).toBe(true);
    expect(layer.mesh.material).toBe(material);
    expect(material.depthWrite).toBe(false);
    expect(material.transparent).toBe(true);
    const geometry = layer.mesh.geometry;
    expect(geometry.drawRange.count).toBe(6);
    const { position, uv, strength } = geometry.attributes;
    const result = {
      position: Array.from(position.array.slice(0, 12)),
      uv: Array.from(uv.array.slice(0, 8)),
      strength: strength.getX(0),
    };
    root.visible = false;
    Reflect.apply(scene.onBeforeRender, scene, []);
    expect(layer.mesh.visible).toBe(false);
    layer.dispose();
    expect(scene.onBeforeRender).toBe(previous);
    return result;
  });
  expect(batches[1]).toEqual(batches[0]);
  expect(batches[1].uv).toEqual([-1, -1, -1, 1, 1, 1, 1, -1]);
  expect(batches[1].strength).toBeCloseTo(0.28);
});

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
