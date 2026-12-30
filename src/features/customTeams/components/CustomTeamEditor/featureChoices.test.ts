import { drawKit, FACE_SIZES, PLAYER_FACES, type PlayerLook } from "@blipit/league";
import { expect, it } from "vitest";

import { hasOwnBeard, ownHairColor } from "./faceCatalog";
import { EYE_COLORS, HAIR_COLORS, withFeatures } from "./featureChoices";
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
  expect(face.features).toMatchObject({ beard: "full", hair: "curly" });
  expect(face.features?.jaw).not.toBe(1);

  const hair = rolled(chosen, "hair", { random: () => 0.99 });
  expect(hair.face).toBe(look.face);
  expect(hair.features).toMatchObject({ jaw: 1, eyeColor: "#4d7a3a" });
  expect(hair.features?.hair).toBeDefined();
  expect(hair.features?.beard).toBeDefined();
  expect(rolled(chosen, "gear", { random: () => 0.3 }).features).toEqual(chosen.features);
});

it("rolls the features with a face: mostly small changes, one that stands out now and then", () => {
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 0x7fffffff) / 0x7fffffff;
  const ROLLS = 2000;
  const standouts: Record<string, number> = {};
  const darkEyes: Record<string, number> = {};
  for (let i = 0; i < ROLLS; i++) {
    const { face, features = {} } = rolled(look, "face", { random });
    const sizes = FACE_SIZES.filter((name) => Math.abs(features[name] ?? 0) > 0);
    expect(sizes.length).toBeGreaterThan(0);
    const large = sizes.filter((name) => Math.abs(features[name]!) > 0.5);
    expect(large.length).toBeLessThanOrEqual(1);
    for (const name of large) standouts[name] = (standouts[name] ?? 0) + 1 / ROLLS;
    for (const name of sizes) expect(Math.abs(features[name]!)).toBeLessThanOrEqual(0.9);
    const eyes = EYE_COLORS.find(({ value }) => value === features.eyeColor)?.label;
    if (eyes && face === "military-male-06") darkEyes[eyes] = (darkEyes[eyes] ?? 0) + 1;
  }
  expect(Object.keys(standouts).sort()).toEqual(["jaw", "noseLength", "noseWidth"]);
  const often = Object.values(standouts).reduce((sum, share) => sum + share, 0);
  expect(often).toBeGreaterThan(0.2);
  expect(often).toBeLessThan(0.3);
  expect(darkEyes.Brown).toBeGreaterThan(0);
  expect(Object.keys(darkEyes)).not.toContain("Blue");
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
