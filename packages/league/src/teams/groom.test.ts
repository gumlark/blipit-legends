import { describe, expect, it } from "vitest";

import { PLAYER_FACES } from "./faces";
import { BEARD_STYLES, HAIR_STYLES } from "./features";
import { groom } from "./groom";
import { parseLook, playerLooks } from "./looks";
import type { PlayerLook } from "./types";

const players = Array.from({ length: 3000 }, (_, i) => ({ id: `pl_${i}`, position: "SS" }));
const {
  groomed: _,
  features: __,
  ...before
} = [...playerLooks("ct_a", { hitters: players.slice(0, 1), pitchers: [] }).values()][0];
const withFace = (face: string): PlayerLook => ({ ...before, face });
const everybody = players.map(({ id }, i) =>
  groom(id, withFace(PLAYER_FACES[i % PLAYER_FACES.length].face)),
);
const shareOf = (is: (look: PlayerLook) => boolean) => everybody.filter(is).length / players.length;

describe("groom", () => {
  it("adds hair and a beard and changes nothing else", () => {
    for (const [i, { features, groomed, ...rest }] of everybody.entries()) {
      expect(groomed).toBe(true);
      expect(features).toMatchObject({ hair: expect.any(String), beard: expect.any(String) });
      expect(rest).toEqual(withFace(PLAYER_FACES[i % PLAYER_FACES.length].face));
    }
    expect(everybody.map(parseLook)).toEqual(everybody);
  });

  it("hands out every style, mostly short hair, and a beard to most", () => {
    const worn = (name: "hair" | "beard") => new Set(everybody.map((l) => l.features![name]));
    expect([...worn("hair")].sort()).toEqual([...HAIR_STYLES].sort());
    expect([...worn("beard")].sort()).toEqual([...BEARD_STYLES].sort());
    expect(shareOf(({ features }) => (features!.hairLength ?? 0) < 0.3)).toBeGreaterThan(0.6);
    expect(shareOf(({ features }) => features!.beard !== "shaved")).toBeGreaterThan(0.6);
    expect(shareOf(({ features }) => features!.beard === "long")).toBeLessThan(0.04);
  });

  it("gives dreadlocks only to those whose hair coils", () => {
    const locks = everybody.filter(({ features }) => features!.hair === "dreadlocks");
    const coiled = PLAYER_FACES.flatMap((one) => (one.coiled ? [one.face] : []));
    expect(new Set(locks.map(({ face }) => face))).toEqual(new Set(coiled));
  });

  it("gives the same player the same hair, whoever does it", () => {
    expect(groom("pl_7", withFace("sports-male-02"))).toEqual(
      groom("pl_7", withFace("sports-male-02")),
    );
  });

  it.each([
    { hair: "curly" },
    { beard: "shaved" },
    { hairColor: "#b98f52" },
    { beardColor: "#b98f52" },
  ] as const)("keeps what somebody chose: %o", (features) => {
    const chosen = { ...before, features };
    expect(groom("pl_1", chosen)).toEqual({ ...chosen, groomed: true });
  });

  it("keeps chosen eyes and nose, which are not hair", () => {
    const features = { eyeColor: "#4d7a3a", noseWidth: 0.5 };
    const look = groom("pl_1", { ...before, features });
    expect(look.features).toMatchObject({ ...features, hair: expect.any(String) });
  });

  it("never does it twice, also when the hair was put back by hand", () => {
    const putBack: PlayerLook = { ...before, groomed: true };
    expect(groom("pl_1", putBack)).toBe(putBack);
    const looks = playerLooks("ct_a", {
      hitters: [{ ...players[1], look: putBack }],
      pitchers: [],
    });
    expect(looks.get("pl_1")).toEqual(putBack);
  });
});
