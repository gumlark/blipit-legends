import { moundHeight } from "@blipit/engine";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { expect, it } from "vitest";

it("lets the ball meet the mound where it is drawn", () => {
  let most = 0;
  for (let x = -3; x <= 3; x += 0.05)
    for (let z = -21; z <= -14; z += 0.05) {
      expect(Math.abs(moundHeight(x, z) - groundHeight(x, z)), `${x} ${z}`).toBeLessThan(0.001);
      most = Math.max(most, moundHeight(x, z));
    }
  expect(most).toBeCloseTo(0.254, 3);
});
