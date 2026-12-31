import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { onDeckSpot } from "@blipit/scene3d/field/geometry";
import { expect, it } from "vitest";

import { jogIn } from "./assemble";

/** How close a way made of straight lines comes to the middle of the plate. */
const nearestToPlate = (way: GroundPoint[]): number =>
  Math.min(
    ...way.slice(1).flatMap((to, i) => {
      const [x, z] = way[i];
      return Array.from({ length: 101 }, (_, k) =>
        Math.hypot(x + ((to[0] - x) * k) / 100, z + ((to[1] - z) * k) / 100),
      );
    }),
  );

it.each([
  ["left", [-45, -70]],
  ["left center", [-25, -85]],
  ["center", [0, -95]],
  ["right center", [25, -85]],
  ["right", [45, -70]],
] as const)("a leadoff hitter coming in from %s goes round the plate", (_, spot) => {
  for (const team of [0, 1] as const) {
    const from: GroundPoint = [spot[0], spot[1]];
    const deck = onDeckSpot(team);
    const way = [from, ...jogIn(from, deck)];
    expect(way[way.length - 1]).toBe(deck);
    // The catcher, the umpire and both batter's boxes are within three metres of it.
    expect(nearestToPlate(way)).toBeGreaterThan(7);
  }
});
