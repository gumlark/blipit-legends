import { expect, it } from "vitest";

import { formOf, neverWindsUp } from "./pitchingForm";

const PITCHERS = Array.from({ length: 400 }, (_, i) => `pitcher-${i}`);
const share = (which: (id: string) => boolean): number =>
  PITCHERS.filter(which).length / PITCHERS.length;

it("gives a league pitchers who throw in clearly different ways", () => {
  const forms = new Set(PITCHERS.map((id) => JSON.stringify(formOf(id))));
  expect(forms.size).toBe(PITCHERS.length);
  expect(share((id) => Math.abs(formOf(id).slot) < 0.5)).toBeGreaterThan(0.5);
  for (const rare of [
    (id: string) => formOf(id).slot < -0.7,
    (id: string) => formOf(id).slot > 0.7,
  ]) {
    expect(share(rare)).toBeGreaterThan(0.01);
    expect(share(rare)).toBeLessThan(0.25);
  }
  // Things anybody sees from the stands, each with a good share of the league.
  for (const seen of [
    (id: string) => formOf(id).coil > 0.4,
    (id: string) => formOf(id).kick > 0.8,
    (id: string) => formOf(id).kick < 0.2,
    (id: string) => formOf(id).hands > 0.6,
    (id: string) => formOf(id).leg > 0.5,
    (id: string) => formOf(id).carries > 0.5,
    (id: string) => formOf(id).carries < -0.5,
  ]) {
    expect(share(seen)).toBeGreaterThan(0.12);
    expect(share(seen)).toBeLessThan(0.45);
  }
  expect(share(neverWindsUp)).toBeGreaterThan(0.15);
  expect(share(neverWindsUp)).toBeLessThan(0.35);
});
