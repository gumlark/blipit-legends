import "fake-indexeddb/auto";

import { divisionsOf, FOUR_TEAM_FORMAT } from "@blipit/league";
import { customTeamToDisplayName } from "@feat/customTeams/adapters/customTeamAdapter";
import { writePlayerRecords } from "@feat/customTeams/storage/customTeamPlayerDocs";
import type { SeasonRecord } from "@feat/league/storage/types";
import {
  makeInitialState,
  saveWizardState,
  type WizardState,
} from "@feat/leagues/wizard/wizardReducer";
import { sendEvent } from "@shared/utils/analytics";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import type { TeamWithRoster } from "@storage/types";
import { rosterOf } from "@test/helpers/customTeams";
import { createTestDb } from "@test/helpers/db";

import LeagueSetupWizard from "./index";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));
vi.mock("@storage/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@storage/db")>()),
  getDb: vi.fn(),
}));

// What the setup shows and stores must agree with what the league store, the generated teams and
// the short rosters do. Everything else about the setup is in LeagueSetupWizard.test.tsx.
let db: BallgameDb;

/** A team of 26, unless `pitchers` leaves it with fewer. */
const insertTeam = async (id: string, name: string, pitchers = 13) => {
  await db.teams.insert({
    id,
    name,
    nameLowercase: name.toLowerCase(),
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    metadata: {},
  });
  await writePlayerRecords(db, id, rosterOf(id, pitchers));
};

const openWizard = (step: WizardState["step"], changes: Partial<WizardState> = {}) => {
  saveWizardState({
    ...makeInitialState(),
    step,
    selectedTeamIds: ["ct_here", "ct_gone"],
    managedTeam: { kind: "own", teamId: "ct_here" },
    ...changes,
  });
  return renderSetup();
};

const renderSetup = () => {
  const router = createMemoryRouter([
    { path: "/", element: <LeagueSetupWizard /> },
    { path: "/leagues", element: <div data-testid="hub" /> },
    { path: "/leagues/:seasonId", element: <div data-testid="season" /> },
  ]);
  render(<RouterProvider router={router} />);
  return router;
};

beforeEach(async () => {
  // Other test files replace this with one that opens nothing, and leave it so.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  sessionStorage.clear();
  db = await createTestDb(getRxStorageMemory());
  vi.mocked(getDb).mockResolvedValue(db);
  await insertTeam("ct_here", "Here");
});

afterEach(async () => {
  await db.close();
});

const managerPicker = () =>
  screen.getByRole<HTMLSelectElement>("combobox", { name: "Which team will you manage?" });
const options = () => Array.from(managerPicker().options).filter((option) => !option.disabled);
const pick = (option: HTMLElement) =>
  fireEvent.change(managerPicker(), { target: { value: option.getAttribute("value") } });

const insertRunningSeason = (name: string, teamIds: string[]) =>
  db.seasons.insert({
    id: `s_${name}`,
    name,
    status: "active",
    createdAt: 1,
    preset: "mini",
    seasonLength: "sprint",
    masterSeed: "seed",
    leagues: [{ id: "lg", name: "League", teamIds, dhEnabled: true }],
    currentGameDay: 0,
    rulesetVersion: 1,
  });

describe("LeagueSetupWizard, with the real league store", () => {
  it("generates no teams for a league that a team has just been taken from", async () => {
    openWizard(6, { selectedTeamIds: ["ct_here"] });
    await screen.findByTestId("create-season-button");
    // Let the first look at the stored teams pass, then take the team as another tab would.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      await insertRunningSeason("Coast League", ["ct_here"]);
      fireEvent.click(screen.getByTestId("create-season-button"));
    });

    expect(await screen.findByText(/Here \(Coast League\)/)).toBeVisible();
    expect(await db.teams.find().exec()).toHaveLength(1);
    expect(await db.seasons.find().exec()).toHaveLength(1);
  });
});

describe("LeagueSetupWizard, when a chosen team is short of players", () => {
  const create = async () => fireEvent.click(await screen.findByTestId("create-season-button"));
  const pitchersOfHere = async () => {
    const [here] = await db.seasonTeams.find({ selector: { customTeamId: "ct_short" } }).exec();
    return (here.rosterSnapshot as unknown as TeamWithRoster["roster"]).pitchers.length;
  };

  beforeEach(async () => {
    await insertTeam("ct_short", "Shorties", 4);
    openWizard(6, { selectedTeamIds: ["ct_short"], managedTeam: { kind: "nobody" } });
  });

  it("asks before the league is made, and fills the team for good", async () => {
    await create();
    const dialog = await screen.findByRole("alertdialog", { name: "Some rosters are short" });
    expect(dialog).toHaveAccessibleDescription(/^Your team has fewer than 26 players, so its/);
    expect(await db.seasons.find().exec()).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Fill every roster" }));
    expect(await screen.findByTestId("season", {}, { timeout: 10_000 })).toBeInTheDocument();
    expect(await pitchersOfHere()).toBe(13);
    expect(await db.players.find({ selector: { teamId: "ct_short" } }).exec()).toHaveLength(26);
  });

  it("makes no league and no teams when the player goes back to the setup", async () => {
    await create();
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByTestId("create-season-button")).toBeEnabled();
    expect(await db.seasons.find().exec()).toHaveLength(0);
    expect((await db.teams.find().exec()).filter(({ autogen }) => autogen)).toHaveLength(0);
    expect(await db.players.find({ selector: { teamId: "ct_short" } }).exec()).toHaveLength(17);
  });
});

describe("LeagueSetupWizard, the team to manage", () => {
  const createSeason = async () => {
    await act(async () => fireEvent.click(screen.getByTestId("create-season-button")));
    await screen.findByTestId("season", {}, { timeout: 10_000 });
    const [season] = await db.seasons.find().exec();
    expect(season.leagues[0].dhEnabled).toBe(true);
    const managed = season.userCustomTeamId;
    return managed ? db.teams.findOne(managed).exec() : null;
  };

  it.each([
    ["allAutogen", [], 8],
    ["mixed", ["ct_here"], 7],
  ] as const)("can be a generated one, with %s", async (teamMode, selectedTeamIds, count) => {
    openWizard(6, {
      teamMode,
      selectedTeamIds: [...selectedTeamIds],
      managedTeam: null,
      seasonLength: "marathon",
      playoffFormat: FOUR_TEAM_FORMAT,
      autogenParity: 100,
    });
    await screen.findByRole("option", { name: "Nobody, just watch" });
    expect(screen.getByTestId("create-season-button")).toBeDisabled();
    expect(options()).toHaveLength(selectedTeamIds.length + count + 1);

    const last = selectedTeamIds.length + count - 1;
    const name = options()[last].textContent;
    pick(options()[last]);
    vi.mocked(sendEvent).mockClear();
    const team = await createSeason();
    expect(vi.mocked(sendEvent).mock.calls).toEqual([
      [
        "league_started",
        {
          teams: 8,
          games: expect.any(Number),
          managed: "yes",
          how: teamMode === "allAutogen" ? "generated" : "picked",
        },
      ],
    ]);
    expect(`${team!.city} ${team!.name}`).toBe(name);
    expect(team!.autogen!.parity).toBe("balanced");
    // Everything else that was chosen is in the season too.
    const [season] = await db.seasons.find().exec();
    expect(season).toMatchObject({ seasonLength: "marathon", playoffFormat: FOUR_TEAM_FORMAT });
    expect(await db.teams.find().exec()).toHaveLength(teamMode === "mixed" ? 8 : 9);
    expect(await db.seasonGames.find().exec()).toHaveLength(168);
  });

  it("goes by the name it will get when an earlier season has the same team", async () => {
    openWizard(6, { teamMode: "allAutogen", selectedTeamIds: [], managedTeam: null });
    await screen.findByRole("option", { name: "Nobody, just watch" });
    const first = options()[0].textContent!;
    const [city, ...name] = first.split(" ");
    cleanup();
    await insertTeam("ct_old", name.join(" "));
    await (await db.teams.findOne("ct_old").exec())!.patch({ city });

    const state = JSON.parse(sessionStorage.getItem("league_wizard_v1")!);
    openWizard(6, state);
    pick(await screen.findByRole("option", { name: `${first} 2` }));
    expect((await createSeason())!.name).toBe(`${name.join(" ")} 2`);
  });
});

it("LeagueSetupWizard makes the divisions that it showed after a swap", async () => {
  openWizard(3, {
    preset: "standard",
    seasonLength: "standard",
    selectedTeamIds: ["ct_here"],
    managedTeam: { kind: "nobody" },
  });
  await screen.findByRole("button", { name: "Here" });
  const teamsIn = (league: string, division: string) =>
    within(
      within(screen.getByRole("group", { name: league })).getByRole("group", { name: division }),
    ).getAllByRole("button");
  fireEvent.click(teamsIn("East League", "North Division")[0]);
  fireEvent.click(teamsIn("West League", "South Division")[0]);
  fireEvent.change(screen.getByRole("textbox", { name: "Name of division 1 in league 1" }), {
    target: { value: "Harbor" },
  });
  const harbor = teamsIn("East League", "Harbor").map((button) => button.textContent);
  expect(harbor).toHaveLength(4);
  fireEvent.click(screen.getByTestId("wizard-next-button"));
  fireEvent.click(screen.getByTestId("create-season-button"));
  expect(await screen.findByTestId("season", {}, { timeout: 20_000 })).toBeInTheDocument();

  const [division] = divisionsOf((await db.seasons.findOne().exec())!.toJSON() as SeasonRecord);
  expect(division.name).toBe("Harbor");
  const teams = await db.teams.findByIds(division.teamIds).exec();
  const stored = division.teamIds.map((id) => customTeamToDisplayName(teams.get(id)!));
  expect(stored).toEqual(harbor);
});
