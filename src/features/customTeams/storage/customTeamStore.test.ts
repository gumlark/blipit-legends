import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import { SANCTIONED_WRITE_CTX } from "@storage/sanctionedWrite";
import {
  findStoredDocs,
  readStoredDocs,
  removeStoredDoc,
  writeStoredDoc,
} from "@storage/storedDocs";
import type { TeamWithRoster } from "@storage/types";
import { makePlayer, makeTeam } from "@test/helpers/customTeams";

import { removeTeamPlayerRecords, writePlayerRecords } from "./customTeamPlayerDocs";
import { populateRoster } from "./customTeamRosterPersistence";
import { _resetLockCacheForTests, makeCustomTeamStore } from "./customTeamStore";
import { CustomTeamGoneError, CustomTeamHasHistoryError, CustomTeamLockedError } from "./errors";
import { findTeamsWithHistory } from "./teamHistory";

vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));
vi.mock(import("@storage/storedDocs"), () => ({
  findStoredDocs: vi.fn(),
  readStoredDocs: vi.fn(),
  removeStoredDoc: vi.fn(),
  writeStoredDoc: vi.fn(),
  withoutMeta: (doc) => doc,
}));
vi.mock(import("@feat/league/utils/seasonLock"), () => ({ withSeasonLock: (task) => task() }));
vi.mock(import("./customTeamPlayerDocs"), () => ({
  writePlayerRecords: vi.fn(),
  removeTeamPlayerRecords: vi.fn(),
}));
vi.mock(import("./customTeamRosterPersistence"), () => ({ populateRoster: vi.fn() }));
vi.mock(import("./teamHistory"), () => ({ findTeamsWithHistory: vi.fn() }));

const teamsTable = { insert: vi.fn(), findOne: vi.fn() };
const db = { teams: teamsTable, seasons: {}, players: {} } as unknown as BallgameDb;
const store = makeCustomTeamStore(async () => db);

const owls = makeTeam({ id: "owls", name: "Owls", nameLowercase: "owls" });
const roster = { lineup: [makePlayer({ id: "p_bat" })] };

/** Stores these teams, of which `locked` are in a season. */
const stored = (teams: TeamWithRoster[], { locked = [] as string[] } = {}) => {
  vi.mocked(readStoredDocs).mockImplementation(
    async (_table, ids) => teams.filter(({ id }) => ids.includes(id)) as never,
  );
  vi.mocked(findStoredDocs).mockImplementation(async (table, selector) => {
    if ((table as unknown) === db.seasons) return [{ leagues: [{ teamIds: locked }] }] as never;
    const { nameLowercase } = selector as { nameLowercase?: string };
    return teams.filter((team) => !nameLowercase || team.nameLowercase === nameLowercase) as never;
  });
};
/** What the last write makes of a team that is on the disk as `now`. */
const writtenOnto = (now: TeamWithRoster) =>
  vi.mocked(writeStoredDoc).mock.lastCall![2](now as never) as unknown as TeamWithRoster | null;

beforeEach(() => {
  vi.resetAllMocks();
  _resetLockCacheForTests();
  stored([owls]);
  vi.mocked(writeStoredDoc).mockResolvedValue(true);
  vi.mocked(findTeamsWithHistory).mockResolvedValue(new Set());
  vi.mocked(writePlayerRecords).mockResolvedValue(new Set(["p_bat"]));
});

describe("the teams on the lists", () => {
  it("leave out hidden ones unless asked, and have their players unless not wanted", async () => {
    const hidden = makeTeam({ id: "hidden", metadata: { archived: true } });
    stored([owls, hidden]);
    vi.mocked(populateRoster).mockImplementation(async (_db, team) => team as never);
    expect((await store.listCustomTeams()).map(({ id }) => id)).toEqual(["owls"]);
    expect(populateRoster).toHaveBeenCalledOnce();
    const all = await store.listCustomTeams({ includeArchived: true, withRoster: false });
    expect(all).toHaveLength(2);
    expect(populateRoster).toHaveBeenCalledOnce();
  });
});

describe("a new team", () => {
  it("is stored with its players under the same id", async () => {
    const id = await store.createCustomTeam({ name: " Suns ", roster });
    expect(teamsTable.insert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id, name: "Suns", nameLowercase: "suns" }),
    );
    expect(writePlayerRecords).toHaveBeenCalledExactlyOnceWith(
      db,
      id,
      expect.objectContaining({ lineup: [expect.objectContaining({ id: "p_bat" })] }),
    );
  });

  it("can't have a name that is taken, and is told when a hidden team has it", async () => {
    await expect(store.createCustomTeam({ name: "OWLS", roster })).rejects.toThrow(
      "already exists",
    );
    stored([{ ...owls, metadata: { archived: true } }]);
    await expect(store.createCustomTeam({ name: "Owls", roster })).rejects.toThrow("hidden team");
    expect(teamsTable.insert).not.toHaveBeenCalled();
  });

  it("may share its name with one of another city when it was generated", async () => {
    stored([{ ...owls, city: "Boise" }]);
    const autogen = { version: 1, theme: "classic", parity: "balanced", baseSeed: "a" };
    const generated = { name: "Owls", autogen, roster };
    await expect(store.createCustomTeam({ ...generated, city: "Boise" })).rejects.toThrow("exists");
    await expect(store.createCustomTeam({ ...generated, city: "Toledo" })).resolves.toBeTruthy();
  });

  it("is taken away again when its players can't be stored", async () => {
    const remove = vi.fn();
    teamsTable.findOne.mockReturnValue({ exec: async () => ({ remove }) });
    vi.mocked(writePlayerRecords).mockRejectedValue(new Error("disk full"));
    await expect(store.createCustomTeam({ name: "Suns", roster })).rejects.toThrow("disk full");
    expect(remove).toHaveBeenCalledOnce();
  });
});

describe("changing a team", () => {
  it("writes only what changed, onto what another tab has made of it", async () => {
    stored([{ ...owls, city: "Boise" }]);
    await store.updateCustomTeam("owls", { name: "Night Owls" });
    const now = { ...owls, city: "Reno", metadata: { archived: true } };
    expect(writtenOnto(now)).toMatchObject({
      ...{ name: "Night Owls", nameLowercase: "night owls", city: "Reno" },
      metadata: { archived: true },
    });
    expect(writePlayerRecords).not.toHaveBeenCalled();
  });

  it("keeps a player whom another tab added, and removes those who left", async () => {
    const [bat, gone, late] = ["p_bat", "p_gone", "p_late"].map((id) => makePlayer({ id }));
    const current = { schemaVersion: 1, lineup: [bat, gone], bench: [late], pitchers: [] };
    vi.mocked(populateRoster).mockResolvedValue({ ...owls, roster: current } as TeamWithRoster);
    const update = { lineup: [bat], bench: [], seenIds: ["p_bat", "p_gone"] };
    await store.updateCustomTeam("owls", { roster: update });
    const { lineup, bench } = vi.mocked(writePlayerRecords).mock.lastCall![2];
    expect([lineup, bench!].map((list) => list.map(({ id }) => id))).toEqual([
      ["p_bat"],
      ["p_late"],
    ]);
    const kept = new Set(["p_bat"]);
    expect(removeTeamPlayerRecords).toHaveBeenCalledExactlyOnceWith(db, "owls", kept);
  });

  it("is refused during a season, except for looks and the season's own changes", async () => {
    stored([owls], { locked: ["owls"] });
    const rename = { name: "Suns" };
    await expect(store.updateCustomTeam("owls", rename)).rejects.toThrow(CustomTeamLockedError);
    expect(writeStoredDoc).not.toHaveBeenCalled();
    await store.updateCustomTeam("owls", { logo: { mascot: "owl" } });
    await store.updateCustomTeam("owls", rename, SANCTIONED_WRITE_CTX);
    expect(writeStoredDoc).toHaveBeenCalledTimes(2);
  });

  it("leaves no players behind when another tab deleted the team meanwhile", async () => {
    vi.mocked(populateRoster).mockResolvedValue(owls);
    vi.mocked(writeStoredDoc).mockResolvedValue(false);
    const change = store.updateCustomTeam("owls", { roster });
    await expect(change).rejects.toThrow(CustomTeamGoneError);
    expect(removeTeamPlayerRecords).toHaveBeenLastCalledWith(db, "owls");
  });
});

describe("deleting a team", () => {
  it("takes its players along", async () => {
    await store.deleteCustomTeam("owls");
    expect(removeStoredDoc).toHaveBeenCalledExactlyOnceWith(db.teams, "owls", {});
    expect(removeTeamPlayerRecords).toHaveBeenCalledExactlyOnceWith(db, "owls");
  });

  it("is refused during a season, and for good once it has played", async () => {
    vi.mocked(findTeamsWithHistory).mockResolvedValue(new Set(["owls"]));
    await expect(store.deleteCustomTeam("owls")).rejects.toThrow(CustomTeamHasHistoryError);
    stored([owls], { locked: ["owls"] });
    await expect(store.deleteCustomTeam("owls")).rejects.toThrow(CustomTeamLockedError);
    expect(removeStoredDoc).not.toHaveBeenCalled();
  });
});

describe("hiding a team", () => {
  /** Lets the write see the stored team, as the real one does. */
  const writeTo = (team: TeamWithRoster | undefined) =>
    vi
      .mocked(writeStoredDoc)
      .mockImplementation(async (_table, _id, change) => Boolean(change(team as never)));

  it("changes nothing else, least of all when it was edited", async () => {
    writeTo(owls);
    await store.setTeamHidden("owls", true);
    expect(writtenOnto(owls)).toEqual({ ...owls, metadata: { archived: true } });
    // It is on the lists already.
    await store.setTeamHidden("owls", false);
    expect(writtenOnto(owls)).toBeNull();
  });

  it("is refused during a season, and says when the team is gone", async () => {
    writeTo(undefined);
    await expect(store.setTeamHidden("owls", true)).rejects.toThrow(CustomTeamGoneError);
    stored([owls], { locked: ["owls"] });
    await expect(store.setTeamHidden("owls", true)).rejects.toThrow(CustomTeamLockedError);
  });
});
