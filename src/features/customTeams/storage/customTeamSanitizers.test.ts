import { describe, expect, it } from "vitest";

import { makePlayer } from "@test/helpers/customTeams";

import { buildRoster, sanitizePlayer } from "./customTeamSanitizers";
import { buildPlayerSig } from "./customTeamSignatures";

describe("permanent player IDs", () => {
  it("gives a player from the editor a new one, and keeps one that a player already has", () => {
    const fresh = makePlayer({ id: "ep_1" });
    expect(sanitizePlayer(fresh, { index: 0 }).id).toMatch(/^p_[\w-]{12}$/);

    const { lineup } = buildRoster({ lineup: [fresh, makePlayer({ id: "p_kept" }), fresh] });
    expect(lineup[1].id).toBe("p_kept");
    expect(lineup[0].id).not.toBe(lineup[2].id);
  });
});

describe("fingerprints", () => {
  it("are given to every player of a roster", () => {
    const { lineup, bench, pitchers } = buildRoster({
      lineup: [makePlayer()],
      bench: [makePlayer({ name: "Bench" })],
      pitchers: [makePlayer({ role: "pitcher" })],
    });
    for (const player of [...lineup, ...bench!, ...pitchers])
      expect(player.fingerprint).toBe(buildPlayerSig(player));
  });
});
