import type { BufferAttribute } from "three";
import { Color, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";

import { dugoutDoor, dugoutTunnel } from "../../field/geometry";
import type { ShelfGlove } from "../types";
import { designFor } from "./design";
import { buildDugouts } from "./dugouts";
import { MeshBuilder } from "./meshBuilder";

const home = { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" };
const parts = {
  masonry: new MeshBuilder(),
  painted: new MeshBuilder(),
  metal: new MeshBuilder(),
  glow: new MeshBuilder(),
};
const gloves: ShelfGlove[] = [];
buildDugouts(
  [{ ...home, home: false, abbreviation: "HAR" }, home],
  { ...parts, gloves },
  designFor("x", home),
);
const material = new MeshBasicMaterial({ side: DoubleSide });
const things = Object.values(parts).map((part) => new Mesh(part.build(), material));

it("places gloves along both lower shelves without stacking them", () => {
  expect(new Set(gloves.map((g) => Math.sign(g.base[0]))).size).toBe(2);
  for (const side of [-1, 1]) {
    const poses = gloves.filter((g) => Math.sign(g.base[0]) === side).map((g) => g.pose);
    expect(new Set(poses).size).toBeGreaterThan(1);
  }
  for (const [i, { base }] of gloves.entries()) {
    expect(base[1]).toBe(1.49);
    for (const other of gloves.slice(i + 1))
      expect(new Vector3(...other.base).distanceTo(new Vector3(...base))).toBeGreaterThan(0.31);
  }
});

it("keeps the adjacent Oakmont gloves distinct and visible from the booth shelf camera", () => {
  const eye = new Vector3(23.17, 1.86, 2.85);
  const pair = gloves.filter(
    ({ base }) => new Vector3(...base).distanceTo(new Vector3(24.78, 1.61, 4.41)) < 0.3,
  );
  expect(pair).toHaveLength(2);
  expect(pair[0]!.pose).not.toBe(pair[1]!.pose);
  for (const { base } of pair) {
    const aim = new Vector3(...base).add(new Vector3(0, 0.08, 0));
    const ray = new Raycaster(eye, aim.clone().sub(eye).normalize(), 0, eye.distanceTo(aim));
    expect(ray.intersectObjects(things, false)).toEqual([]);
  }
});

const doors = ([0, 1] as const).flatMap((team) =>
  (["plate", "outfield"] as const).map((door) => ({ team, door })),
);

/** People vanish behind it, so it has to be where they walk, and dark. */
it.each(doors)("has a dark doorway where team $team goes in, $door end", ({ team, door }) => {
  const { inside } = dugoutDoor(team, door);
  const { before, hidden } = dugoutTunnel(team, door);
  for (const aside of [-0.25, 0, 0.25]) {
    for (const height of [0.2, 1, 1.9]) {
      const [x, z] = [hidden[0] - before[0], hidden[1] - before[1]];
      const long = Math.hypot(x, z);
      const from = new Vector3(
        before[0] + (z / long) * aside,
        height,
        before[1] - (x / long) * aside,
      );
      const ray = new Raycaster(from, new Vector3(x, 0, z).normalize(), 0, long);
      const [hit] = ray.intersectObjects(things, false);
      expect(hit, `${aside} to the side, ${height} up`).toBeDefined();
      // Behind it there is room for a body.
      expect(long - hit!.distance).toBeGreaterThan(0.35);
      const colors = (hit!.object as Mesh).geometry.getAttribute("color") as BufferAttribute;
      const { r, g, b } = new Color().fromBufferAttribute(colors, hit!.face!.a);
      expect(Math.max(r, g, b)).toBeLessThan(0.05);
    }
  }
  // Nothing stands in the way from the opening in the rail.
  const [x, z] = [before[0] - inside[0], before[1] - inside[1]];
  const way = new Raycaster(
    new Vector3(inside[0], 0.9, inside[1]),
    new Vector3(x, 0, z).normalize(),
    0,
    Math.hypot(x, z),
  );
  expect(way.intersectObjects(things, false)).toEqual([]);
});
