import { describe, expect, it } from "vitest";

import type { PlayerLook } from "@storage/types";

import { withGear } from "./playerParts";

const look = (more: Partial<PlayerLook>): PlayerLook =>
  ({ face: "male-adult-12", ...more }) as PlayerLook;

describe("withGear", () => {
  it("copies what he wears, his catcher's mask too, and leaves the face", () => {
    const from = look({ face: "sports-male-01", highSocks: true, catcherMask: "hockey" });
    expect(withGear(look({ highSocks: false, catcherMask: "classic" }), from)).toMatchObject({
      face: "male-adult-12",
      highSocks: true,
      catcherMask: "hockey",
    });
  });

  it("leaves a picked mask alone when the other one picked none", () => {
    expect(withGear(look({ catcherMask: "hockey" }), look({})).catcherMask).toBe("hockey");
    expect(withGear(look({}), look({}))).not.toHaveProperty("catcherMask");
  });
});
