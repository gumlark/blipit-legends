import { Group, Scene, Vector3 } from "three";
import { expect, it, vi } from "vitest";

import { contactNodes } from "./contactNodes";
import { contactMaterial, createContactLayer, projectContact } from "./contactShadows";
import { contactSources } from "./contactSources";

it("projects the same ankle above turf and a raised bag, fading from the low end", () => {
  const toe = new Vector3(0, 0.064, 0);
  const heel = new Vector3(0.24, 0.31, 0);
  const emit = vi.fn();
  projectContact(toe, heel, 0.1, () => 0.064, emit);
  expect(emit).toHaveBeenCalledWith(0, 0, 1, 0, 0.1, 0.1, 0.28);
  projectContact(toe, heel, 0.1, () => 0, emit);
  expect(emit.mock.calls[1][6]).toBeCloseTo(0.28 * 0.6 ** 2);
  projectContact(heel, heel, 0.1, () => 0.064, emit);
  expect(emit).toHaveBeenCalledTimes(2);
});

it("uses the same signed UVs, opacity and contact positions on both paths", () => {
  const node = contactNodes();
  expect(node.opacityNode).toBeTruthy();
  const point = new Vector3(19, 0, -19);
  const batches = [contactMaterial(), node].map((material) => {
    const scene = new Scene();
    const previous = scene.onBeforeRender;
    const layer = createContactLayer(scene, material);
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
