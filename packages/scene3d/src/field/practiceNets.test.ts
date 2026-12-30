import { expect, it } from "vitest";

import { NET, netBetween, pushedBy } from "./practiceNets";

it("stops a ball at the pitcher's screen, except through the opening", () => {
  expect(netBetween([0.5, 1, -15], [0.5, 1, -16], "R")).toMatchObject({
    ...{ at: [0.5, 1, -15.6], way: [0, 0, -1], by: "screen", isFrame: false },
  });
  expect(netBetween([-0.6, 1.6, -15], [-0.6, 1.6, -16], "R")).toBeNull();
  expect(netBetween([-0.6, 1.6, -15], [-0.6, 1.6, -16], "L")?.by).toBe("screen");
  expect(netBetween([1.15, 1, -15], [1.15, 1, -16], "R")?.isFrame).toBe(true);
  expect(netBetween([3, 1, -15], [3, 1, -16], "R")).toBeNull();
});

it("closes the cage on every side but the field's", () => {
  const plate = [0, 1, 0] as const;
  const to = (x: number, y: number, z: number) => netBetween([...plate], [x, y, z], "R");
  expect(to(5, 1.2, 1)).toMatchObject({ by: "cage", way: [1, 0, 0] });
  expect(to(-5, 1.2, 1)).toMatchObject({ by: "cage", way: [-1, 0, 0] });
  expect(to(0.4, 6, 1)).toMatchObject({ by: "cage", way: [0, 1, 0] });
  expect(to(0.3, 1.4, 9)).toMatchObject({ by: "cage", way: [0, 0, 1] });
  expect(to(0, 3, -9)).toBeNull();
});

it("lets the net give way and come back to rest", () => {
  expect(pushedBy(NET.gives)).toBeCloseTo(NET.depth);
  expect([pushedBy(0), pushedBy(NET.still)]).toEqual([0, 0]);
});
