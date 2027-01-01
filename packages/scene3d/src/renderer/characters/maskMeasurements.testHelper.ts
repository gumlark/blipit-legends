import { Triangle, Vector3 } from "three";
import { expect } from "vitest";

import type { PartGeometry } from "./assets";
import { ZONES } from "./rig";

// Read dimensions on the decoded GLBs, in bind-space millimetres.
// Reviews 6562927166 and 6563549361 on #850 define the sections and the 5 mm tolerance.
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

// Intersect the actual painted shell so a step between the guide heights
// cannot pass by moving the vertices that happen to be at those heights.
export function hockeyCrown(body: PartGeometry) {
  const faces = triangles(body, "helmet");
  const shell = vertices(body, "helmet");
  const rows = [
    ...new Set(shell.filter((p) => p.y >= 1770 && Math.abs(p.z - 50) < 0.1).map((p) => p.y)),
  ].sort((a, b) => a - b);
  expect(rows.length).toBeGreaterThanOrEqual(6);
  for (const [y, target] of [
    [1792, 104],
    [1804, 101],
    [1816, 95],
    [1828, 87],
    [1840, 77],
    [1846, 69],
    [1852, 58],
    [1858, 38],
  ]) {
    const slice = section(faces, y);
    for (const side of [-1, 1]) {
      const half = Math.max(...slice.map((p) => p.x * side));
      expect(Math.abs(half - target), "half width at " + y).toBeLessThanOrEqual(3.5);
    }
  }
  for (const side of [-1, 1]) {
    // Follow the outer meridian up to the pole. Ignore identical
    // vertices duplicated by UV seams, but reject horizontal ledges.
    const profile = rows.map((y) => {
      const xs = shell
        .filter((p) => p.y === y && p.x * side >= 0 && Math.abs(p.z - 50) < 0.1)
        .map((p) => p.x * side);
      expect(new Set(xs).size).toBe(1);
      const half = xs[0];
      expect(Math.max(...shell.filter((p) => p.y === y).map((p) => side * p.x))).toBeCloseTo(
        half,
        1,
      );
      return { y, half };
    });
    let angle = 0;
    for (let i = 1; i < profile.length; i++) {
      const a = profile[i - 1],
        b = profile[i];
      expect(b.half).toBeLessThan(a.half);
      const turn = Math.atan2(a.half - b.half, b.y - a.y);
      expect(turn).toBeGreaterThanOrEqual(angle - 0.025);
      expect(turn - angle).toBeLessThan(0.6);
      angle = turn;
    }
  }
}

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
    [1610, 171],
    [1640, 191],
    [1670, 206],
    [1790, 208],
    [1820, 188],
    [1845, 150],
  ]) {
    size("width at " + y, width(section(f, y)), w);
  }
  // The reviewer allowed up to 8 mm extra on either side at the jaw.
  for (const [y, limit] of [
    [1610, 171],
    [1640, 191],
  ]) {
    expect(width(section(f, y))).toBeLessThanOrEqual(limit + 0.1);
  }
  // Full-length hair and the widest jaw set the final cutaway. Sample
  // the trailing edge of the plate, excluding the separate rear guard.
  // The nominal checkpoints are z=-30,10,50,90,130. Limit the rise
  // permitted by the fit exception. Cutaways on the old shell rose by 45 mm.
  const edges = f.flatMap(({ a, b, c }) => [
    [a, b],
    [b, c],
    [c, a],
  ]);
  for (const [z, y, clearance] of [
    [-30, 1672, 13],
    [10, 1650, 14],
    [50, 1625, 20],
    [90, 1598, 14],
    [130, 1572, 5],
  ]) {
    const heights = edges
      .filter(([a, b]) => a.z <= z !== b.z <= z)
      .map(([a, b]) => a.y + ((b.y - a.y) * (z - a.z)) / (b.z - a.z));
    const edge = Math.min(...heights);
    expect(edge).toBeGreaterThanOrEqual(y - 5);
    expect(edge).toBeLessThanOrEqual(y + clearance);
  }
  size("chin tip", width(shell.filter((p) => p.y < 1565)), 30);
  // Follow the crown in the sagittal plane, interpolating each edge at z.
  const midline = edges.filter(
    ([a, b]) => Math.max(Math.abs(a.x), Math.abs(b.x)) < 0.05 && Math.min(a.y, b.y) > 1780,
  );
  for (const [z, y] of [
    [-50, 1832],
    [-25, 1848],
    [0, 1856],
    [50, 1862],
    [110, 1855],
    [140, 1842],
    [165, 1818],
    [182, 1790],
  ]) {
    const heights = midline
      .filter(
        ([a, b]) =>
          Math.abs(a.z - b.z) > 0.05 &&
          Math.min(a.z, b.z) <= z + 0.05 &&
          Math.max(a.z, b.z) >= z - 0.05,
      )
      .map(([a, b]) => a.y + ((b.y - a.y) * (z - a.z)) / (b.z - a.z));
    // The small forehead opening interrupts the seam at its tip.
    const samples = shell
      .filter((p) => Math.abs(p.x) < 0.05 && Math.abs(p.z - z) < 0.05)
      .map((p) => p.y);
    size("crown at z " + z, Math.max(...heights, ...samples), y);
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
      const attachment = band.filter((p) => Math.abs(p.x) < 48);
      expect(attachment.length).toBeGreaterThan(0);
      expect(min(attachment, "z")).toBeGreaterThan(-63);
      expect(min(band, "z")).toBeLessThan(-55);
      expect(max(band, "z")).toBeGreaterThan(-48);
      expect(Math.max(...band.map((p) => p.x * sign))).toBeLessThan(85);
    }
  }
  size("crown elastic width", width(elastic.filter((p) => p.y > 1780)), 25);
  const cage = vertices(mask, "metal");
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
    expect(width(section(triangles(mask, "metal"), y))).toBeLessThanOrEqual(width(section(f, y)));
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
  size("dome width", width(dome), 200);
  size("dome rear", min(dome, "z"), -66);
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
  // The short bill grows directly from the lower edge, including on
  // the reduced meshes. Check the joint across both sides and the middle.
  const surface = triangles(body, "helmet");
  const rim = new Set<string>();
  const bill: Point[] = [];
  for (const { a, b, c } of surface) {
    if (Math.max(a.y, b.y, c.y) < 1730) {
      bill.push(a, b, c);
    } else {
      for (const p of [a, b, c]) rim.add(p.toArray().join(","));
    }
  }
  const seam = bill.filter((p) => p.z < 0 && rim.has(p.toArray().join(",")));
  expect(min(bill, "z")).toBeLessThan(-110);
  expect(width(seam)).toBeGreaterThan(140);
  expect(seam.some((p) => Math.abs(p.x) < 1)).toBe(true);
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
  // At the front the strap turns in behind the upper side rail.
  // Its low anchor used to hang below the dome at y=1720.
  for (const side of [-1, 1]) {
    const ends = straps.filter((p) => p.x * side > 50 && p.z > 130);
    expect(ends.length).toBeGreaterThan(0);
    expect(Math.max(...ends.map((p) => Math.abs(p.x)))).toBeLessThan(90);
    size("strap at upper rail", (min(ends, "y") + max(ends, "y")) / 2, 1751);
  }
  size("crown strap width", width(straps.filter((p) => p.y > 1858)), 25);
  // The 40 mm rear mark is centred at y=1752. Both arms of the Y
  // must leave its full width clear, including the spans between vertices.
  const rear = triangles(mask, "strap").filter((t) => Math.max(t.a.z, t.b.z, t.c.z) < -40);
  for (let y = 1732; y <= 1772; y++) {
    const slice = section(rear, y);
    for (const sign of [-1, 1]) {
      const x = slice.filter((p) => p.x * sign > 0).map((p) => Math.abs(p.x));
      expect(Math.min(...x)).toBeGreaterThan(20);
      expect(Math.min(...x)).toBeLessThan(55);
    }
  }
  const crossing = straps.filter((p) => p.z < -50 && Math.abs(p.x) < 2 && p.y < 1732);
  size("rear elastic centre", (max(crossing, "y") + min(crossing, "y")) / 2, 1718);
  const closest = new Vector3();
  const toShell = (p: Point) =>
    Math.min(...surface.map((t) => t.closestPointToPoint(p, closest).distanceTo(p)));
  expect(Math.min(...pad.map(toShell))).toBeLessThan(3);
  // No exemption for the front turns. Test the outside of the 2 mm
  // elastic as well as the inside, including between the attachment points.
  for (const point of straps) expect(toShell(point)).toBeLessThanOrEqual(3);
  const middle = new Vector3();
  for (const { a, b, c } of triangles(mask, "strap")) {
    if (Math.max(a.y, b.y, c.y) > 1780) continue;
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      middle.lerpVectors(from, to, 0.5);
      expect(toShell(middle)).toBeLessThanOrEqual(3);
    }
  }
}
