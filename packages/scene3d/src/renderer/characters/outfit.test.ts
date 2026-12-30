import { expect, it } from "vitest";

import type { CharacterSpec } from "../types";
import { createIdentity } from "./identity";
import { createOutfit } from "./outfit";

const hand = (head: CharacterSpec["head"], glove: CharacterSpec["glove"], kind = "player") => {
  const spec = {
    id: "somebody",
    kind,
    look: { primary: "#1f3a68", secondary: "#b3202c", home: true, abbreviation: "BLP" },
    head,
    glove,
    throws: "R",
    catcherGear: false,
  } as CharacterSpec;
  return createOutfit(spec, { ...createIdentity(spec), battingGloves: true }).paints.hand.covers;
};

it("leaves a hitter his batting gloves when he has no helmet on, and gives no fielder a pair", () => {
  expect(hand("helmet", "none")).toBe(true);
  expect(hand("none", "none")).toBe(true);
  expect(hand("none", "field")).toBeFalsy();
  expect(hand("cap", "none")).toBeFalsy();
  expect(hand("cap", "field")).toBeFalsy();
  expect(hand("none", "none", "umpire")).toBeFalsy();
});
