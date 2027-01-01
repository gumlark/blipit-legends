import type { State } from "@feat/gameplay/context/index";
import { expect, it } from "vitest";

import { helmetOf } from "../timeline/cast";

it("moves the ear guard to the other side with a switch hitter", () => {
  const against = (arm: "L" | "R"): State =>
    ({
      atBat: 0,
      activePitcherIdx: [0, 0],
      rosterPitchers: [[], ["arm"]],
      handednessByTeam: [{ both: "S", left: "L", right: "R" }, { arm }],
    }) as unknown as State;
  const flap = (id: string, arm: "L" | "R") => helmetOf(against(arm), id).earFlap;
  expect([flap("both", "R"), flap("both", "L")]).toEqual(["r", "l"]);
  expect([flap("left", "R"), flap("left", "L")]).toEqual(["r", "r"]);
  expect([flap("right", "R"), flap("right", "L")]).toEqual(["l", "l"]);
});
