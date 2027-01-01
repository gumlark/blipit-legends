import { expect, it } from "vitest";

import { HatLining, liningFor, remembered, SKULL } from "./tuck";

const right = new Float32Array([0.1, 1.7, 0, 0.1, 1.83, 0, 0.1, 1.765, 0.12]);
const triangle = new Uint16Array([0, 1, 2]);

it("shares a fixed helmet only with the same mesh and ear flap", () => {
  const part = { position: right, index: triangle };
  const hat = liningFor(part, right, false);
  const same = liningFor(part, right, false);
  const left = liningFor(part, right, true);
  expect(same).toBe(hat);
  expect(remembered(same)).toBe(remembered(hat));
  expect(left).toBe(liningFor(part, right, true));
  expect(hat.reach(1, 0, 0)).toBeCloseTo(0.1);
  expect(left.reach(1, 0, 0)).toBe(Infinity);
  expect(left.reach(-1, 0, 0)).toBeCloseTo(0.1);
  const wider = right.map((v, i) => (i % 3 === 0 ? 2 * v : v));
  expect(liningFor(part, wider, false).reach(1, 0, 0)).toBeCloseTo(0.2);
  expect(liningFor(part, right, false)).toBe(hat);
  expect(liningFor({ ...part, index: new Uint16Array() }, right, false).reach(1, 0, 0)).toBe(
    Infinity,
  );
});

it("keeps a small triangle covering only the corners of four direction cells", () => {
  const points = new Float32Array([
    -0.0001, 1.7649, 0.145, 0.0001, 1.7649, 0.145, 0, 1.7651, 0.145,
  ]);
  const hat = new HatLining(points, triangle);
  for (const x of [-1e-5, 1e-5])
    for (const y of [-1e-5, 1e-5]) expect(hat.reach(x, y, 1)).toBeCloseTo(0.1, 6);
});

it("finds the closest triangle even across the back seam and directly overhead", () => {
  const points = new Float32Array([
    -0.005, 1.865, 0.04, 0.005, 1.865, 0.04, 0, 1.865, 0.051, -0.005, 1.815, 0.04, 0.005, 1.815,
    0.04, 0, 1.815, 0.051, -0.03, 1.71, -0.05, 0.03, 1.71, -0.05, 0, 1.81, -0.05,
  ]);
  const hat = new HatLining(points, new Uint16Array([0, 1, 2, 3, 4, 5, 6, 7, 8]));
  expect(hat.reach(0, 1, 0)).toBeCloseTo(0.05);
  for (const side of [-1, 1]) expect(hat.reach(side * 1e-9, 0, -1)).toBeCloseTo(SKULL[2] + 0.05);
  expect(hat.reach(0, 0, 0)).toBe(Infinity);
});
