import { expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { follow } from "./followTrack";
import { ScriptDraft } from "./scriptDraft";

it("keeps a cover in stride through a short hesitation without a reversal", () => {
  const cover = new ScriptDraft(makeMatchupState()).add({
    role: "3B",
    side: "R",
    team: 1,
    playerId: "p",
    at: [-20, -28],
    yaw: 0,
    equipment: { glove: "field", head: "cap" },
    idle: "field_ready",
  });
  const way = Array.from({ length: 31 }, (_, i) => ({
    t: i / 10,
    at: [-20, -28 + Math.min(i, 14) * 0.3 + Math.max(0, i - 16) * 0.3] as const,
  }));
  follow(cover, way, { from: 0, until: 3, spot: way[30].at, then: "field_ready" });
  for (const t of [1.4, 1.5, 1.6]) expect(cover.speedAt(t)).toBeGreaterThan(2);
});
