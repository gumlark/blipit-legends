import { Box3, type InstancedMesh, Mesh, Raycaster, Vector3 } from "three";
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

it("bulges where a ball hits the net and hangs still again", () => {
  const gear = createPracticeGear("R");
  const sheet = gear.group.children[1] as Mesh;
  const deepest = () => {
    const { position } = sheet.geometry.attributes;
    return Math.min(...Array.from({ length: position!.count }, (_, i) => position!.getZ(i)));
  };
  const still = deepest();
  const hit = { at: [0.4, 0.6, -15.6], way: [0, 0, -1] } as const;
  gear.push({ at: [...hit.at], way: [...hit.way] }, 0.07);
  expect(deepest()).toBeLessThan(still - 0.2);
  gear.push({ at: [...hit.at], way: [...hit.way] }, 2);
  expect(deepest()).toBeCloseTo(still);
});

it("marks where balls came down, and closes the frame in on the zone", () => {
  const { group, mark, help } = createPracticeGear("R");
  const cones = group.children[2] as InstancedMesh;
  mark([10, 0, -50], true);
  for (let i = 0; i < 80; i++) mark([i, 0, -60], false);
  expect(cones.count).toBe(61);
  const zone = { left: -0.2, right: 0.2, bottom: 0.5, top: 1, z: -0.5 };
  const width = () => new Box3().setFromObject(group.children[3]!).getSize(new Vector3()).x;
  const widths = [1, 0.5, 0].map((ahead) => {
    help({ zone, hasBox: true, ahead, isNow: ahead === 0, isFaint: false });
    return width();
  });
  expect(widths[0]).toBeGreaterThan(widths[1]!);
  expect(widths[1]).toBeGreaterThan(widths[2]!);
  help(null);
  expect(group.children[3]!.visible).toBe(false);
});
