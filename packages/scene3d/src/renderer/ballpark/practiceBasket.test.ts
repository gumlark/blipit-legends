import type { InstancedMesh } from "three";
import { expect, it } from "vitest";

import { BASKET, basketSpot } from "../../field/ballBasket";
import { createPracticeGear } from "./practiceGear";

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
