import { drawKit, PLAYER_FACES, type PlayerLook } from "@blipit/league";
import { expect, it } from "vitest";

import { hasOwnBeard, ownHairColor } from "./faceCatalog";
import { withFeatures } from "./featureChoices";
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
  expect(hair.features).toMatchObject({ hair: "ponytail", beard: "long", jaw: 1 });
  expect(rolled(chosen, "gear", { random: () => 0.3 }).features).toEqual(chosen.features);
});

it("knows a hair color for every face, also for a shaved head", () => {
  for (const { face } of PLAYER_FACES) expect(ownHairColor(face)).toMatch(/^#[0-9a-f]{6}$/);
  expect(parseInt(ownHairColor("business-male-04").slice(1, 3), 16)).toBeLessThan(100);
  expect(hasOwnBeard("police-male-07")).toBe(true);
});
