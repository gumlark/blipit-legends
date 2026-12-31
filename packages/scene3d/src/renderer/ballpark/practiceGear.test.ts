import { Box3, type InstancedMesh, Mesh, Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";

import { BASKET, basketSpot } from "../../field/ballBasket";
import { createPracticeGear } from "./practiceGear";
import { outline } from "./timingFrame";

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

it("marks where balls came down, and fills the outline of the zone", () => {
  const { group, mark, help } = createPracticeGear("R");
  const cones = group.children[2] as InstancedMesh;
  mark([10, 0, -50], true);
  for (let i = 0; i < 80; i++) mark([i, 0, -60], false);
  expect(cones.count).toBe(61);
  const zone = { left: -0.2, right: 0.2, bottom: 0.5, top: 1, z: -0.5 };
  const timing = group.children[3]!;
  const drawn = () => timing.children.map(({ visible }) => visible);
  const pitch = { zone, hasBox: true, isNow: false, isFaint: false, isStill: false };
  help({ ...pitch, ahead: 0.5 });
  expect(drawn()).toEqual([true, true, false]);
  const { x } = new Box3().setFromObject(timing).getSize(new Vector3());
  // It stays where the zone is.
  expect(x).toBeLessThan(0.45);
  help({ ...pitch, ahead: 0, isNow: true });
  expect(drawn()).toEqual([true, false, true]);
  help({ ...pitch, ahead: 0.5, isStill: true, hasBox: false });
  expect(drawn()).toEqual([false, false, false]);
  help(null);
  expect(group.children[3]!.visible).toBe(false);
});

it("fills the outline from the bottom up both sides alike", () => {
  const zone = { left: -0.2, right: 0.2, bottom: 0.5, top: 1, z: 0 };
  const long = (full: number) => outline(zone, full).reduce((sum, [, , w, h]) => sum + w + h, 0);
  expect([long(0), long(0.5), long(1)].map((v) => +v.toFixed(3))).toEqual([0, 0.9, 1.8]);
  expect(outline(zone, 0.1).every(([, y]) => y === 0.5)).toBe(true);
});

it("draws as many balls as there are, where they are", () => {
  const gear = createPracticeGear("R");
  const pile = gear.group.children.find(
    (part) => (part as InstancedMesh).instanceMatrix?.count > BASKET.holds * 3,
  ) as InstancedMesh;
  expect(pile.count).toBe(0);
  const at = basketSpot("R");
  gear.fill([
    { at, turn: [0, 0, 0, 1] },
    { at: [1, 2, 3], turn: [0, 0, 0, 1] },
  ]);
  expect(pile.count).toBe(2);
  const last = 16 + 12;
  expect([...pile.instanceMatrix.array.slice(last, last + 3)]).toEqual([1, 2, 3]);
  gear.dispose();
});

it("stands on the side of the throwing arm", () => {
  expect(basketSpot("R")[0]).toBeLessThan(0);
  expect(basketSpot("L")[0]).toBeGreaterThan(0);
});
