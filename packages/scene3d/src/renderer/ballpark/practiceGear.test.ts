import { Box3, Mesh, Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";

import { createPracticeGear } from "./practiceGear";

const hits = (arm: "L" | "R", from: Vector3, to: Vector3) => {
  const { group } = createPracticeGear(arm);
  group.updateMatrixWorld(true);
  const way = to.clone().sub(from);
  return new Raycaster(from, way.clone().normalize(), 0, way.length()).intersectObject(group, true);
};

it("leaves the way from either pitcher's hand to the plate free", () => {
  const plate = new Vector3(0, 0.8, 0);
  expect(hits("R", new Vector3(-0.6, 1.8, -16.7), plate)).toHaveLength(0);
  expect(hits("L", new Vector3(0.6, 1.8, -16.7), plate)).toHaveLength(0);
});

it("stands round the plate and before the mound", () => {
  const { group } = createPracticeGear("R");
  const box = new Box3().setFromObject(group);
  expect(box.min.y).toBeGreaterThan(-0.1);
  expect(box.min.z).toBeLessThan(-15);
  expect(box.max.z).toBeGreaterThan(5);
});

it("gives everything back", () => {
  const { group, dispose } = createPracticeGear("L");
  const freed = new Set<unknown>();
  group.traverse((part) => {
    if (part instanceof Mesh) part.geometry.addEventListener("dispose", () => freed.add(part));
  });
  dispose();
  expect(freed.size).toBeGreaterThan(0);
});
