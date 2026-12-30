import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import { expect, it } from "vitest";

import { GEAR_SHAPES } from "../../physics/gearShapes";
import { bindCrown, slump } from "./crown";

const { points } = GEAR_SHAPES.crown;
const top = points.length - 3;

/** The points of the crown themselves as cloth, and one spot on the bill. */
const cap = (): BufferGeometry => {
  const at = [...points.map((mm) => mm / 1000), 0, -0.04, 0.16];
  const geometry = new BufferGeometry();
  const normals = at.map((_, i) => (i % 3 === 1 ? 1 : 0));
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  bindCrown(geometry);
  return geometry;
};

it("moves the cloth with the crown, leaves the bill, and takes its shape again", () => {
  const geometry = cap();
  const { position, normal } = geometry.attributes;
  const before = Array.from(position.array);
  const gave = points.map(() => 0);
  gave[top + 1] = -0.05;
  slump(geometry, gave);
  const moved = Array.from(position.array).map((value, i) => value - before[i]);
  expect(moved[top + 1]).toBeCloseTo(-0.05, 3);
  expect(moved.slice(-3)).toEqual([0, 0, 0]);
  for (let i = 0; i < normal.count; i++)
    expect(new Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 3);
  // The cloth around the dent faces its middle now.
  expect(Array.from(normal.array).some((value) => Math.abs(value) > 0.1 && value < 0.99)).toBe(
    true,
  );
  slump(geometry);
  expect(Array.from(position.array)).toEqual(before);
});

it("leaves alone what has no crown", () => {
  expect(() => slump(new BufferGeometry(), [1, 2, 3])).not.toThrow();
});
