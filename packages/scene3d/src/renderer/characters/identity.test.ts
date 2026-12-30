import type { PlayerFeatures } from "@blipit/league";
import { describe, expect, it } from "vitest";

import { createIdentity } from "./identity";
import { ownHair } from "./ownHair";
import people from "./people.json";

describe("createIdentity", () => {
  it("keeps all selected facial hair on every face, including photographed beards", () => {
    for (const { face } of people) {
      for (const beard of [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ] as const) {
        const look = { face, tint: 1, beard };
        expect(createIdentity({ id: "p1", kind: "player" }, look).beard, face).toEqual(beard);
      }
    }
  });

  it("colors the beard drawn on a face like the photograph until a color or hair is chosen", () => {
    const drawn = (features?: PlayerFeatures) =>
      createIdentity(
        { id: "p1", kind: "player" },
        { face: "business-male-04", tint: 1, beard: [0, 1, 0], features },
      ).drawnBeard;
    expect(drawn({ jaw: 0.5 })).toBe(drawn());
    expect(drawn({ hairColor: "#aa5522" })).toBe(0xaa5522);
    expect(drawn({ hairColor: "#aa5522", beardColor: "#111111" })).toBe(0x111111);
    expect(drawn({ hair: "curly" })).not.toBe(drawn());
  });

  it("grows hair that is much darker than the skin, except for the one with blond hair", () => {
    for (const { face, tone } of people) {
      const share = ownHair(face)[0] / tone[0];
      expect(share, face).toBeLessThan(face === "male-adult-16" ? 0.3 : 0.2);
    }
  });
});
