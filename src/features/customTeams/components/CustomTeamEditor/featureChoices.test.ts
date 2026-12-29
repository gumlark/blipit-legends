import { drawKit, PLAYER_FACES, type PlayerLook } from "@blipit/league";
import { expect, it } from "vitest";

import { hasOwnBeard, ownHairColor } from "./faceCatalog";
import { HAIR_COLORS, withFeatures } from "./featureChoices";
import { rolled } from "./randomLooks";

const look: PlayerLook = {
  face: "sports-male-02",
  tint: 1,
  beard: { goatee: 0, full: 0, scruff: 0 },
  height: 185,
  bulk: 0,
  softness: 0.2,
  ...drawKit("ann"),
};

it("changes one choice, keeps the others, and forgets what goes back to the face's own", () => {
  const bearded = withFeatures(look, { beard: "full", jaw: 0.4 });
  expect(bearded).toEqual({ ...look, features: { beard: "full", jaw: 0.4 } });
  expect(withFeatures(bearded, { jaw: 0 }).features).toEqual({ beard: "full" });
  expect(withFeatures(bearded, { jaw: 0, beard: undefined })).toEqual(look);
  expect(withFeatures(look, {})).not.toHaveProperty("features");
});

it("rolls hair and beard without the face, and a face without the hair", () => {
  const chosen = withFeatures(look, { beard: "full", hair: "curly", jaw: 1, eyeColor: "#4d7a3a" });
  const face = rolled(chosen, "face", { random: () => 0.5 });
  expect(face.face).not.toBe(look.face);
  expect(face.features).toEqual({ beard: "full", hair: "curly" });

  const hair = rolled(chosen, "hair", { random: () => 0.99 });
  expect(hair.face).toBe(look.face);
  expect(hair.features).toMatchObject({ jaw: 1, eyeColor: "#4d7a3a" });
  expect(hair.features?.hair).toBeDefined();
  expect(hair.features?.beard).toBeDefined();
  expect(rolled(chosen, "gear", { random: () => 0.3 }).features).toEqual(chosen.features);
});

it("rolls hair colors that go with the face, with a rare exception", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 0x7fffffff) / 0x7fffffff;
  const ROLLS = 2000;
  const shares = (face: string) => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < ROLLS; i++) {
      const { hairColor } = rolled({ ...look, face }, "hair", { random }).features!;
      const label = HAIR_COLORS.find(({ value }) => value === hairColor)?.label ?? "Own";
      counts[label] = (counts[label] ?? 0) + 1 / ROLLS;
    }
    return counts;
  };
  for (const { face } of PLAYER_FACES) expect(shares(face).Own, face).toBeGreaterThan(0.45);
  for (const face of ["military-male-06", "male-adult-12", "police-male-01", "business-male-02"]) {
    const { Red = 0, Blond = 0, Gray = 0 } = shares(face);
    expect(Red + Blond + Gray, face).toBeLessThan(0.025);
    expect(Red + Blond + Gray, face).toBeGreaterThan(0);
  }
  expect(shares("male-adult-16").Blond).toBeGreaterThan(0.25);
  expect(shares("sports-male-02").Red).toBeGreaterThan(0.02);
});

it("knows a hair color for every face, also for a shaved head", () => {
  for (const { face } of PLAYER_FACES) expect(ownHairColor(face)).toMatch(/^#[0-9a-f]{6}$/);
  expect(parseInt(ownHairColor("business-male-04").slice(1, 3), 16)).toBeLessThan(100);
  expect(hasOwnBeard("police-male-07")).toBe(true);
});
