import { expect, it } from "vitest";

import { BAT_PROFILE } from "../../packages/engine/src/physics/batProfile";
import { BAT } from "../../packages/engine/src/physics/impact";
import { BAT_PROFILE as rows } from "../../packages/scene3d/src/renderer/characters/turnedBat";

it("preserves every radius and the cupped end of the renderer's turned bat", () => {
  const from = Math.min(...rows.map(([x]) => x));
  const to = Math.max(...rows.map(([x]) => x));

  // Local Y in the mesh is relative to the lower hand. The animation
  // skeleton uses -70 and +790 mm, which are not the raw mesh stations.
  expect(from).toBe(-0.075);
  expect(to).toBe(0.7755);
  expect(to - from).toBeCloseTo(0.8505, 10);
  expect(BAT.length).toBe(0.86);
  expect(BAT_PROFILE).toHaveLength(rows.length);
  for (const [i, [y, radius]] of rows.entries()) {
    const [station, wood] = BAT_PROFILE[i]!;
    expect(station).toBeCloseTo(((y - from) * BAT.length) / (to - from), 10);
    expect(wood).toBe(radius);
  }
  expect(Math.max(...rows.map(([, r]) => r))).toBe(0.0329);
  expect(rows.at(-1)).toEqual([0.76, 0]);
});
