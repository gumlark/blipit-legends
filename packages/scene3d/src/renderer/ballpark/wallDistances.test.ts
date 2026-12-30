import type { CanvasTexture } from "three";
import {
  type BufferAttribute,
  Color,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  Raycaster,
  Texture,
  Vector3,
} from "three";
import { expect, it } from "vitest";

import { penEnds } from "../../field/bullpen";
import { FENCE_HEIGHT } from "../../field/geometry";
import { designFor } from "./design";
import { createFences } from "./fences";
import { angleOf, fenceAt, WALL_LENGTH } from "./layout";
import { MeshBuilder } from "./meshBuilder";
import { numberWidth, PAINTABLE, paintDistances, WALL_DISTANCES } from "./wallDistances";

/** Running position measured from center field, negative toward left. */
const fromCenter = (u: number): number => (u > WALL_LENGTH / 2 ? u - WALL_LENGTH : u);
const spans = WALL_DISTANCES.map(({ feet, u }) => {
  const [middle, half] = [fromCenter(u), numberWidth(feet) / 2];
  return { feet, from: middle - half, to: middle + half };
});

const corners = ({ geometry }: Mesh): [x: number, y: number, z: number][] => {
  const position = geometry.attributes.position as BufferAttribute;
  return Array.from({ length: position.count }, (_, i) => [
    position.getX(i),
    position.getY(i),
    position.getZ(i),
  ]);
};

it("has a number at both poles, in both gaps and in center field", () => {
  expect(WALL_DISTANCES.map(({ feet }) => feet)).toEqual([330, 380, 400, 380, 330]);
  for (const { feet } of WALL_DISTANCES)
    for (const digit of String(feet)) expect(PAINTABLE).toContain(digit);
});

const texture = new Texture() as CanvasTexture;
const sheet = { texture, rect: () => [0, 0, 1, 1] as const, count: 4, house: () => 0, calm: [] };
const home = { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" };

it("keeps the numbers clear of the signs, the bullpens and the poles", () => {
  const fences = createFences(designFor("x", home), sheet, new MeshBuilder(), new MeshBuilder());
  const boards: Mesh[] = [];
  fences.group.traverse((child) => {
    if (child instanceof Mesh && (child.material as MeshStandardMaterial).map === texture)
      boards.push(child);
  });
  const signs = boards
    .flatMap(corners)
    .filter(([, , z]) => z < -60)
    .map(([x, , z]) => fromCenter(fenceAt(angleOf(x, z))));
  expect(signs.length).toBeGreaterThan(20);
  const pens = ([0, 1] as const).map((team) => penEnds(team).map(fromCenter));
  const pole = fenceAt(Math.PI / 4);
  for (const { feet, from, to } of spans) {
    // The pieces of a sign are up to 2 m long, so its corners leave no gap that a number fits in.
    const nearest = Math.min(...signs.map((u) => Math.max(from - u, u - to)));
    expect(nearest, `${feet} beside a sign`).toBeGreaterThan(0.2);
    for (const [start, end] of pens)
      expect(to < start! - 0.2 || from > end! + 0.2, `${feet} beside a bullpen`).toBe(true);
    expect(Math.max(-from, to)).toBeLessThan(pole - 0.2);
  }
  fences.dispose();
});

it("paints them on the wall below its yellow line, facing home plate", () => {
  const paint = new MeshBuilder();
  paintDistances(paint);
  const mesh = new Mesh(paint.build());
  const spots = corners(mesh);
  expect(spots.length).toBeGreaterThan(500);
  for (const [, y] of spots) {
    expect(y).toBeGreaterThan(0.3);
    expect(y).toBeLessThan(FENCE_HEIGHT - 0.3);
  }
  const normal = mesh.geometry.attributes.normal as BufferAttribute;
  spots.forEach(([x, , z], i) => {
    expect(normal.getX(i) * x + normal.getZ(i) * z).toBeLessThan(0);
  });
  mesh.geometry.dispose();
});

/** From behind the plate a pitched ball flies across the number in center field. */
it("paints the number behind the pitcher less than half as bright as a ball", () => {
  const { r, g, b } = new Color(WALL_DISTANCES[2]!.paint);
  expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeLessThan(0.4);
});

/** Any closer, and from 120 m away the pads would flicker through the paint. */
it("stands every number a centimetre or more in front of the pads", () => {
  const painted = new MeshBuilder();
  createFences(designFor("x", home), sheet, painted, new MeshBuilder()).dispose();
  const wall = new Mesh(painted.build(), new MeshBasicMaterial());
  const paint = new MeshBuilder();
  paintDistances(paint);
  const spots = corners(new Mesh(paint.build()));
  // Pieces of a number come in fours. The middle of each has the paint in front and a pad behind.
  for (let i = 0; i < spots.length; i += 4) {
    const middle = new Vector3();
    for (const spot of spots.slice(i, i + 4)) middle.add(new Vector3(...spot).divideScalar(4));
    const inward = new Vector3(-middle.x, 0, -middle.z).normalize();
    const from = middle.clone().addScaledVector(inward, 1);
    const hits = new Raycaster(from, inward.clone().negate(), 0, 2).intersectObject(wall);
    const depths = [...new Set(hits.map(({ distance }) => Math.round(distance * 1e4) / 1e4))];
    expect(depths[0]!).toBeCloseTo(1, 2);
    const pad = depths.find((depth) => depth > depths[0]! + 0.002);
    expect(pad! - depths[0]!).toBeGreaterThan(0.01);
    // At most as deep as the groove between two pads.
    expect(pad!).toBeLessThan(1.15);
  }
  wall.geometry.dispose();
});
