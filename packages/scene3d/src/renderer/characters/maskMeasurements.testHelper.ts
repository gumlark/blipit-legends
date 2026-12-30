import { Triangle, Vector3 } from "three";
import { expect } from "vitest";

import type { PartGeometry } from "./assets";
import { ZONES } from "./rig";

// Read dimensions on the decoded GLBs, in bind-space millimetres.
// Review 6562927166 on #850 defines the sections and the 5 mm tolerance.
type Point = Vector3;
const point = (part: PartGeometry, i: number) =>
  new Vector3().fromArray(part.position, i * 3).multiplyScalar(1000);
function vertices(part: PartGeometry, zone: string) {
  return Array.from(part.zone, (z, i) => (ZONES[z] === zone ? point(part, i) : null)).filter(
    (v): v is Point => !!v,
  );
}

function triangles(part: PartGeometry, zone: string) {
  const result: Triangle[] = [];
  for (let i = 0; i < part.index.length; i += 3) {
    if (ZONES[part.zone[part.index[i]]] !== zone) continue;
    result.push(
      new Triangle(
        point(part, part.index[i]),
        point(part, part.index[i + 1]),
        point(part, part.index[i + 2]),
      ),
    );
  }
  return result;
}

function section(faces: Triangle[], height: number) {
  const hits: Point[] = [];
  for (const { a, b, c } of faces) {
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const below = u.y <= height;
      if (below !== v.y <= height) hits.push(u.clone().lerp(v, (height - u.y) / (v.y - u.y)));
    }
  }
  return hits;
}

const min = (p: Point[], axis: "x" | "y" | "z") => Math.min(...p.map((v) => v[axis]));
const max = (p: Point[], axis: "x" | "y" | "z") => Math.max(...p.map((v) => v[axis]));
const width = (p: Point[]) => max(p, "x") - min(p, "x");
const size = (name: string, value: number, want: number) => {
  expect
    .soft(Math.abs(value - want), `${name} measured ${value.toFixed(1)} mm, expected ${want} ±5`)
    .toBeLessThanOrEqual(5);
};

export function hockeySize(body: PartGeometry, mask: PartGeometry) {
  const hard = vertices(body, "helmet");
  // The nape plate is the only painted part below the rear opening, between its two sides.
  const onPlate = (p: Point) => p.y < 1795 && p.z < -48 && Math.abs(p.x) < 60;
  const shell = hard.filter((p) => !onPlate(p)),
    plate = hard.filter(onPlate);
  const f = triangles(body, "helmet");
  size("shell rear", min(shell, "z"), -55);
  size("shell front", max(shell, "z"), 185);
  size("depth", max(shell, "z") - min(shell, "z"), 240);
  size("chin", min(shell, "y"), 1564);
  size("crown", max(shell, "y"), 1862);
  size("temples", width(shell.filter((p) => p.y >= 1699 && p.y <= 1761)), 216);
  for (const [y, w] of [
    [1580, 105],
    [1610, 155],
    [1640, 175],
    [1670, 200],
    [1790, 200],
    [1820, 165],
    [1845, 105],
  ]) {
    size("width at " + y, width(section(f, y)), w);
  }
  size("plate rear", min(plate, "z"), -75);
  size("depth with plate", max(shell, "z") - min(plate, "z"), 260);
  size("plate width", width(plate), 115);
  size("plate base", min(plate, "y"), 1663);
  size("plate top", max(plate, "y"), 1792);
  size("plate height", max(plate, "y") - min(plate, "y"), 130);
  const topGap =
    min(
      shell.filter((p) => p.z < -45 && Math.abs(p.x) < 44),
      "y",
    ) - max(plate, "y");
  expect(topGap).toBeGreaterThanOrEqual(10);
  expect(topGap).toBeLessThanOrEqual(25);
  for (const y of [1712, 1725, 1745, 1762]) {
    const back = section(f, y).filter((p) => p.z < -47);
    for (const sign of [-1, 1]) {
      const side = back.filter((p) => p.x * sign > 0);
      const gap = Math.min(
        ...side
          .filter(onPlate)
          .flatMap((a) => side.filter((p) => !onPlate(p)).map((b) => a.distanceTo(b))),
      );
      expect.soft(gap, `plate gap at ${y}`).toBeGreaterThanOrEqual(10);
      expect.soft(gap, `plate gap at ${y}`).toBeLessThanOrEqual(25);
    }
  }
  const elastic = vertices(body, "strap");
  expect(elastic.length).toBeGreaterThan(0);
  expect(max(elastic, "z")).toBeLessThan(0);
  // Each side band should bridge the gap, then turn forward inside the rim.
  for (const sign of [-1, 1]) {
    for (const height of [1712, 1762]) {
      const band = elastic.filter((p) => p.x * sign > 30 && Math.abs(p.y - height) < 18);
      size("side elastic width", max(band, "y") - min(band, "y"), 25);
      expect(min(band, "z")).toBeLessThan(-65);
      expect(max(band, "z")).toBeGreaterThan(-48);
      expect(Math.max(...band.map((p) => p.x * sign))).toBeLessThan(85);
    }
  }
  size("crown elastic width", width(elastic.filter((p) => p.y > 1780)), 25);
  const cage = vertices(mask, "cage");
  expect(width(cage)).toBeLessThanOrEqual(200);
  const nose = max(cage, "z");
  size("nose box", nose, 212);
  size(
    "chin rail",
    max(
      cage.filter((p) => p.y < 1595),
      "z",
    ),
    205,
  );
  const step =
    nose -
    max(
      cage.filter((p) => p.y > 1745),
      "z",
    );
  expect(step).toBeGreaterThanOrEqual(20);
  expect(step).toBeLessThanOrEqual(25);
  for (const y of [1584, 1628, 1661, 1698, 1756]) {
    expect(width(section(triangles(mask, "cage"), y))).toBeLessThanOrEqual(width(section(f, y)));
  }
  for (const [height, w] of [
    [1720, 165],
    [1640, 155],
  ]) {
    const lip = section(f, height)
      .filter((p) => p.x > 0)
      .sort((a, b) => b.z - a.z)[0];
    if (height === 1720) size("opening depth", lip.z, 90);
    size("opening at " + height, 2 * lip.x, w);
  }
}

export function classicSize(body: PartGeometry, mask: PartGeometry) {
  const shell = vertices(body, "helmet");
  const dome = shell.filter((p) => p.y >= 1730);
  size("dome width", width(dome), 222);
  size("dome rear", min(dome, "z"), -80);
  size("dome front", max(dome, "z"), 178);
  size("crown", max(dome, "y"), 1867);
  size(
    "front rim",
    min(
      dome.filter((p) => p.z > 170),
      "y",
    ),
    1752,
  );
  expect(min(shell, "z")).toBeLessThan(-110);
  for (const sign of [-1, 1]) {
    const ear = shell.filter((p) => sign * p.x > 90 && p.z > 21 && p.z < 80);
    expect(min(ear, "y")).toBeGreaterThan(1720);
  }
  const frame = vertices(mask, "cage");
  size("cheek width", width(frame), 185);
  size("bottom", min(frame, "y"), 1565);
  size("top", max(frame, "y"), 1785);
  size("nose", max(frame, "z"), 218);
  const pad = vertices(mask, "pad").filter((p) => p.y > 1730);
  size("brow cushion bottom", min(pad, "y"), 1755);
  size("brow cushion top", max(pad, "y"), 1785);
  size(
    "pad thickness",
    max(
      pad.filter((p) => Math.abs(p.x) < 2),
      "z",
    ) -
      min(
        pad.filter((p) => Math.abs(p.x) < 2),
        "z",
      ),
    25,
  );
  size("pad breadth", max(pad, "y") - min(pad, "y"), 32);
  expect(vertices(body, "strap")).toHaveLength(0);
  const straps = vertices(mask, "strap");
  expect(straps.length).toBeGreaterThan(0);
  size(
    "harness anchor",
    min(
      straps.filter((p) => p.z > 110),
      "y",
    ) + 12.5,
    1720,
  );
  size("crown strap width", width(straps.filter((p) => p.y > 1858)), 25);
  const atBack = straps.filter((p) => p.z < -79);
  expect(atBack.some((p) => Math.abs(p.y - 1760) < 5)).toBe(true);
  const surface = triangles(body, "helmet");
  const closest = new Vector3();
  const toShell = (p: Point) =>
    Math.min(...surface.map((t) => t.closestPointToPoint(p, closest).distanceTo(p)));
  expect(Math.min(...pad.map(toShell))).toBeLessThan(3);
  // The frame-to-ear span is free. Elsewhere even the outside of the
  // 2 mm webbing must be within 3 mm of the actual reduced helmet.
  let worst = 0;
  for (const p of straps) {
    if (p.y < 1734 && p.z > 110) continue;
    const gap = toShell(p);
    worst = Math.max(worst, gap);
  }
  expect(worst).toBeLessThanOrEqual(3.06);
}
