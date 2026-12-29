import type { InstancedMesh } from "three";
import { expect, it } from "vitest";

import { BASKET, basketSpot } from "../../field/ballBasket";
import { createPracticeGear } from "./practiceGear";

it("draws as many balls as there are, where they are", () => {
  const gear = createPracticeGear("R");
  const pile = gear.group.children.find(
    (part) => (part as InstancedMesh).instanceMatrix?.count > BASKET.holds * 3,
  ) as InstancedMesh;
  const spare = pile.count;
  expect(spare).toBeGreaterThan(8);
  const at = basketSpot("R");
  gear.fill([
    { at, turn: [0, 0, 0, 1] },
    { at: [1, 2, 3], turn: [0, 0, 0, 1] },
  ]);
  expect(pile.count).toBe(spare + 2);
  const last = (spare + 1) * 16 + 12;
  expect([...pile.instanceMatrix.array.slice(last, last + 3)]).toEqual([1, 2, 3]);
  gear.dispose();
});

it("stands on the side of the throwing arm", () => {
  expect(basketSpot("R")[0]).toBeLessThan(0);
  expect(basketSpot("L")[0]).toBeGreaterThan(0);
});
