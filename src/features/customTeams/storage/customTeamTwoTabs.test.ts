import "fake-indexeddb/auto";

import { beforeEach, describe, expect, it } from "vitest";

import { makePlayer } from "@test/helpers/customTeams";
import { openTwoTabs } from "@test/helpers/twoTabs";

import { makeCustomTeamStore } from "./customTeamStore";
import { CustomTeamGoneError } from "./errors";

let first: ReturnType<typeof makeCustomTeamStore>;
let second: typeof first;
let id: string;

beforeEach(async () => {
  [first, second] = (await openTwoTabs()).map((db) => makeCustomTeamStore(async () => db));
  id = await first.createCustomTeam({
    name: "Owls",
    city: "Boise",
    roster: { lineup: [makePlayer(), makePlayer()], bench: [], pitchers: [] },
  });
  // Both have it open.
  await first.getCustomTeam(id);
  await second.getCustomTeam(id);
});

describe("a team that is open in two tabs", () => {
  it("can be saved in both, and keeps what only the other one changed", async () => {
    await first.updateCustomTeam(id, { city: "Toledo" });
    await second.updateCustomTeam(id, { name: "Hawks" });
    await first.updateCustomTeam(id, { abbreviation: "HWK" });
    expect(await first.getCustomTeam(id)).toMatchObject({
      name: "Hawks",
      city: "Toledo",
      abbreviation: "HWK",
    });
  });

  it("loses the player whom one tab removed after the other one saved", async () => {
    const { roster } = (await second.getCustomTeam(id))!;
    const [kept, removed] = roster.lineup;
    await first.updateCustomTeam(id, { roster });
    await second.updateCustomTeam(id, { roster: { ...roster, lineup: [kept] } });
    const ids = (await second.getCustomTeam(id))!.roster.lineup.map((player) => player.id);
    expect(ids).toEqual([kept.id]);
    expect(ids).not.toContain(removed.id);
  });

  it("keeps a player whom the other tab added after this one read the team", async () => {
    const { roster } = (await second.getCustomTeam(id))!;
    const seenIds = roster.lineup.map((player) => player.id);
    const [batter, pitcher] = [makePlayer(), makePlayer({ role: "pitcher" })];
    await first.updateCustomTeam(id, {
      roster: { ...roster, bench: [batter], pitchers: [pitcher] },
    });
    const lineup = [roster.lineup[0]];
    await second.updateCustomTeam(id, { roster: { lineup, bench: [], pitchers: [], seenIds } });
    const saved = (await second.getCustomTeam(id))!.roster;
    const idsOf = (list: { id: string }[] = []) => list.map((player) => player.id);
    expect(idsOf(saved.lineup)).toEqual(idsOf(lineup));
    expect(idsOf(saved.bench)).toEqual([batter.id]);
    expect(idsOf(saved.pitchers)).toEqual([pitcher.id]);
  });

  it("is read and listed as the other tab left it", async () => {
    const { roster } = (await first.getCustomTeam(id))!;
    const added = makePlayer();
    await first.updateCustomTeam(id, { city: "Toledo", roster: { ...roster, bench: [added] } });
    expect((await second.getCustomTeam(id))!.roster.bench?.map((p) => p.id)).toEqual([added.id]);
    expect((await second.listCustomTeams()).map(({ city }) => city)).toEqual(["Toledo"]);
    await first.deleteCustomTeam(id);
    expect(await second.listCustomTeams()).toEqual([]);
  });

  it("can be deleted after the other tab changed it, and then says that it is gone", async () => {
    await first.updateCustomTeam(id, { city: "Toledo" });
    await second.deleteCustomTeam(id);
    await expect(first.updateCustomTeam(id, { name: "Hawks" })).rejects.toThrow(
      CustomTeamGoneError,
    );
    expect(await second.getCustomTeam(id)).toBeNull();
  });
});
