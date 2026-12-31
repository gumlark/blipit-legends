import * as React from "react";

import { FOUR_TEAM_FORMAT } from "@blipit/league";
import {
  namesOfGeneratedTeams,
  saveGeneratedTeams,
} from "@feat/customTeams/storage/generatedTeams";
import { createSeason, quickStart } from "@feat/league/storage/leagueStore";
import { findPlayingTeams } from "@feat/league/storage/playingTeams";
import { storedTeamIds } from "@feat/league/storage/storedTeams";
import type { SeasonRecord } from "@feat/league/storage/types";
import { useStoredRecords } from "@feat/leagues/hooks/useStoredRecords";
import {
  makeInitialState,
  saveWizardState,
  type WizardState,
} from "@feat/leagues/wizard/wizardReducer";
import { sendEvent } from "@shared/utils/analytics";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import type { TeamRecord } from "@storage/types";

import LeagueSetupWizard from "./index";

// What the setup reads and what it hands over to be stored. LeagueSetupWizard.integration.test.tsx
// makes leagues for real.
const askAboutRosters = vi.hoisted(() =>
  vi.fn<(ids: string[], goAhead: string) => Promise<boolean>>(),
);

vi.mock(import("@shared/utils/analytics"), () => ({ sendEvent: vi.fn() }));
// It only takes a real database.
vi.mock("rxdb/plugins/react", () => ({
  RxDatabaseProvider: ({ children }: React.PropsWithChildren) => children,
}));
vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));
vi.mock(import("@feat/leagues/hooks/useStoredRecords"), () => ({ useStoredRecords: vi.fn() }));
vi.mock(import("@feat/leagues/hooks/useShortRosters"), () => ({
  useShortRosters: () => ({ askAboutRosters, question: null }),
}));
vi.mock(import("@feat/league/storage/leagueStore"), () => ({
  createSeason: vi.fn(),
  quickStart: vi.fn(),
}));
vi.mock(import("@feat/league/storage/playingTeams"), () => ({ findPlayingTeams: vi.fn() }));
vi.mock(import("@feat/league/storage/storedTeams"), () => ({ storedTeamIds: vi.fn() }));
vi.mock(import("@feat/customTeams/storage/generatedTeams"), () => ({
  namesOfGeneratedTeams: vi.fn(),
  saveGeneratedTeams: vi.fn(),
}));

let teams: TeamRecord[];
let seasons: SeasonRecord[];

const addTeam = (id: string, name: string) =>
  teams.push({
    id,
    name,
    nameLowercase: name.toLowerCase(),
    schemaVersion: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    metadata: {},
  });

const makeSeason = (id: string, name: string, teamIds: string[]): SeasonRecord => ({
  id,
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
const addRunningSeason = (name: string, teamIds: string[]) =>
  seasons.push(makeSeason(`s_${name}`, name, teamIds));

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

const chosen = () => JSON.parse(sessionStorage.getItem("league_wizard_v1") ?? "{}").selectedTeamIds;

/** The ids that the store gives to new teams. */
const generatedIds = (count: number) => Array.from({ length: count }, (_, i) => `ct_new${i}`);

/** Presses the last button and waits for the page of the new season. */
const createLeague = async () => {
  fireEvent.click(screen.getByTestId("create-season-button"));
  await screen.findByTestId("season");
};

beforeEach(() => {
  // Other test files replace this with one that opens nothing, and leave it so.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  sessionStorage.clear();
  vi.clearAllMocks();
  teams = [];
  seasons = [];
  addTeam("ct_here", "Here");
  vi.mocked(getDb).mockResolvedValue({} as BallgameDb);
  vi.mocked(useStoredRecords).mockImplementation((collection) => ({
    records: (collection === "teams" ? teams : seasons) as never[],
    error: null,
    loading: false,
  }));
  askAboutRosters.mockResolvedValue(true);
  vi.mocked(storedTeamIds).mockImplementation(async (_, ids) => new Set(ids));
  vi.mocked(findPlayingTeams).mockResolvedValue({ playingIds: [], problem: null });
  vi.mocked(namesOfGeneratedTeams).mockImplementation(async (_, generated) =>
    generated.map(({ city, name }) => `${city} ${name}`),
  );
  vi.mocked(saveGeneratedTeams).mockImplementation(async (_, generated) =>
    generatedIds(generated.length),
  );
  const season = makeSeason("s_new", "New", ["ct_1", "ct_2"]);
  vi.mocked(createSeason).mockResolvedValue(season);
  vi.mocked(quickStart).mockResolvedValue(season);
});

const managerPicker = () =>
  screen.getByRole<HTMLSelectElement>("combobox", { name: "Which team will you manage?" });
const options = () => Array.from(managerPicker().options).filter((option) => !option.disabled);
const pick = (option: HTMLElement) =>
  fireEvent.change(managerPicker(), { target: { value: option.getAttribute("value") } });

describe("LeagueSetupWizard, while another league plays", () => {
  it("shows which team is taken and by which league, and can't choose it", async () => {
    addTeam("ct_free", "Free");
    addRunningSeason("Coast League", ["ct_here"]);
    openWizard(2, { selectedTeamIds: ["ct_free", "ct_here"] });

    const taken = await screen.findByRole("checkbox", { name: "Here Playing in Coast League" });
    expect(taken).toBeDisabled();
    const all = screen.getAllByRole("checkbox");
    expect(all.map((box) => box.closest("label")?.textContent?.trim())).toEqual([
      "Free",
      expect.stringMatching(/^Here/),
    ]);
    expect(all[0]).toBeEnabled();
    await waitFor(() => expect(chosen()).toEqual(["ct_free"]));
    expect(taken).not.toBeChecked();
  });

  it("suggests a name that isn't taken", async () => {
    addRunningSeason("New League", ["ct_elsewhere"]);
    openWizard(6, { selectedTeamIds: ["ct_here"] });
    expect(await screen.findByTestId("season-name-field")).toHaveAttribute(
      "placeholder",
      "New League 2",
    );
    await createLeague();
    expect(createSeason).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "New League 2" }),
    );
  });

  it("generates no teams for a league that a team has just been taken from", async () => {
    vi.mocked(findPlayingTeams).mockResolvedValue({
      playingIds: ["ct_here"],
      problem: "Playing already: Here (Coast League).",
    });
    openWizard(6, { selectedTeamIds: ["ct_here"] });
    fireEvent.click(await screen.findByTestId("create-season-button"));

    expect(await screen.findByText(/Here \(Coast League\)/)).toBeVisible();
    expect(screen.getByTestId("create-season-button")).toBeDisabled();
    await waitFor(() => expect(chosen()).toEqual([]));
    expect(saveGeneratedTeams).not.toHaveBeenCalled();
    expect(createSeason).not.toHaveBeenCalled();
  });
});

it("LeagueSetupWizard stores nothing when the player goes back over a short roster", async () => {
  askAboutRosters.mockResolvedValue(false);
  openWizard(6, { selectedTeamIds: ["ct_here"] });
  const create = await screen.findByTestId("create-season-button");
  await act(async () => fireEvent.click(create));
  expect(askAboutRosters).toHaveBeenCalledExactlyOnceWith(["ct_here"], "Create League");
  expect(create).toBeEnabled();
  expect(saveGeneratedTeams).not.toHaveBeenCalled();
  expect(createSeason).not.toHaveBeenCalled();
});

describe("LeagueSetupWizard, when a chosen team is gone", () => {
  it("drops a team that was deleted before the setup was opened again", async () => {
    openWizard(2);
    expect(await screen.findByRole("checkbox", { name: "Here" })).toBeChecked();
    await waitFor(() => expect(chosen()).toEqual(["ct_here"]));
  });

  it("refuses the season, stores nothing, and can be put right", async () => {
    addTeam("ct_gone", "Gone");
    // Another tab may delete a team without this one hearing of it.
    vi.mocked(storedTeamIds).mockResolvedValueOnce(new Set(["ct_here"]));
    openWizard(6);
    fireEvent.click(await screen.findByTestId("create-season-button"));

    expect(await screen.findByText(/One of the chosen teams no longer exists/)).toBeVisible();
    expect(screen.getByTestId("create-season-button")).toBeDisabled();
    expect(saveGeneratedTeams).not.toHaveBeenCalled();
    expect(createSeason).not.toHaveBeenCalled();
    await waitFor(() => expect(chosen()).toEqual(["ct_here"]));

    fireEvent.click(screen.getByRole("button", { name: "← Back" }));
    expect(screen.getByRole("checkbox", { name: "Gone" })).not.toBeChecked();
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    await createLeague();
    expect(createSeason).toHaveBeenCalledOnce();
    const [{ leagues }] = vi.mocked(createSeason).mock.calls[0];
    expect(leagues[0].teamIds).toEqual(["ct_here", ...generatedIds(7)]);
  });
});

describe("LeagueSetupWizard, entering and leaving setup", () => {
  it("lets a direct visitor close to Leagues without dropping the draft", async () => {
    openWizard(2);
    const next = await screen.findByTestId("wizard-next-button");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(next, { key: "Escape" });
    expect(await screen.findByTestId("hub")).toBeInTheDocument();
    expect(chosen()).toEqual(["ct_here"]);
  });

  it("offers retry on a failed load without losing a selected team", async () => {
    vi.mocked(getDb).mockRejectedValueOnce(new Error("Temporarily unavailable"));
    openWizard(2, { selectedTeamIds: ["ct_here"] });
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("checkbox", { name: "Here" })).toBeChecked();
  });

  it("guards a pending create and lets you retry on the same review after a transient failure", async () => {
    const router = openWizard(6, { selectedTeamIds: ["ct_here"], seasonName: "City league" });
    const create = await screen.findByTestId("create-season-button");
    let rejectSave!: (error: Error) => void;
    vi.mocked(createSeason).mockReturnValueOnce(
      new Promise<SeasonRecord>((_, reject) => {
        rejectSave = reject;
      }),
    );
    create.focus();
    fireEvent.click(create);
    expect(create).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("season-name-field")).toBeDisabled();
    expect(managerPicker()).toBeDisabled();
    fireEvent.click(create);
    fireEvent.keyDown(create, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await act(async () => {
      await router.navigate("/leagues");
    });
    expect(screen.queryByTestId("hub")).toBeNull();
    expect(createSeason).toHaveBeenCalledOnce();
    await act(async () => rejectSave(new Error("Storage busy")));
    expect(await screen.findByText("Storage busy")).toBeVisible();
    expect(create).toHaveFocus();
    expect(screen.getByTestId("season-name-field")).toHaveValue("City league");
    fireEvent.click(create);
    await screen.findByTestId("season");
    expect(router.state.historyAction).toBe("REPLACE");
    expect(sessionStorage.getItem("league_wizard_v1")).toBeNull();
    expect(createSeason).toHaveBeenCalledTimes(2);
  });
});

describe("LeagueSetupWizard, advanced settings on Teams", () => {
  it("keeps both seeds optional to edit and validates the master seed before drawing divisions", async () => {
    openWizard(2, {
      preset: "standard",
      seasonLength: "standard",
      teamMode: "allAutogen",
      masterSeed: "season",
      autogenSeed: "clubs",
    });
    const next = await screen.findByTestId("wizard-next-button");
    expect(next).toBeEnabled();
    const advanced = screen.getByText("Advanced");
    expect(advanced.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(advanced);
    const master = screen.getByTestId("master-seed-input");
    expect(master).toHaveValue("season");
    const autogen = screen.getByLabelText("Autogen seed");
    expect(autogen).toHaveValue("clubs");
    fireEvent.click(screen.getByRole("button", { name: "Re-roll autogen seed" }));
    expect(autogen).not.toHaveValue("clubs");
    expect(master).toHaveValue("season");
    fireEvent.change(master, { target: { value: "   " } });
    expect(master).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Master seed must not be empty.")).toBeVisible();
    expect(next).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Re-roll master seed" }));
    expect(next).toBeEnabled();
    fireEvent.change(master, { target: { value: "draw" } });
    fireEvent.click(next);
    expect(screen.getByTestId("redraw-divisions-button")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Teams" }));
    expect(screen.getByTestId("master-seed-input")).toHaveValue("draw");
  });

  it("opens a former Seed draft at both saved keys without persisting disclosure state", async () => {
    const draft = {
      ...makeInitialState(),
      step: 5,
      masterSeed: "saved draw",
      autogenSeed: "saved teams",
      selectedTeamIds: ["ct_here"],
    };
    sessionStorage.setItem("league_wizard_v1", JSON.stringify(draft));
    renderSetup();
    const master = await screen.findByTestId("master-seed-input");
    expect(master.closest("details")).toHaveAttribute("open");
    expect(master).toHaveValue("saved draw");
    expect(screen.getByLabelText("Autogen seed")).toHaveValue("saved teams");
    await waitFor(() =>
      expect(JSON.parse(sessionStorage.getItem("league_wizard_v1")!)).toEqual({
        ...draft,
        step: 2,
      }),
    );
  });

  it("exposes invalid draft values, with no roster key when all teams are handpicked", async () => {
    openWizard(2, { teamMode: "handpick", masterSeed: "" });
    const master = await screen.findByTestId("master-seed-input");
    expect(master.closest("details")).toHaveAttribute("open");
    expect(screen.queryByLabelText("Autogen seed")).toBeNull();
  });
});

describe("LeagueSetupWizard, team parity", () => {
  it("says what the slider gives", async () => {
    openWizard(2);
    const slider = await screen.findByRole("slider", { name: "Team parity" });
    expect(slider).toHaveAttribute("aria-valuetext", "Balanced");
    fireEvent.change(slider, { target: { value: "40" } });
    expect(screen.getByText("Team parity (Uneven)")).toBeVisible();
    fireEvent.change(slider, { target: { value: "0" } });
    expect(screen.getByText("Team parity (Lopsided)")).toBeVisible();
    fireEvent.change(slider, { target: { value: "100" } });
    expect(screen.getByText("Team parity (Balanced)")).toBeVisible();
  });

  it.each(["allAutogen", "mixed"] as const)(
    "asks for balanced teams at the Balanced end with %s",
    async (teamMode) => {
      openWizard(6, {
        teamMode,
        autogenParity: 100,
        selectedTeamIds: ["ct_here"],
        managedTeam: { kind: "nobody" },
      });
      await screen.findByTestId("create-season-button");
      await createLeague();
      if (teamMode === "allAutogen") {
        const [{ autogenOptions }] = vi.mocked(quickStart).mock.calls[0];
        expect(autogenOptions).toEqual({ count: 8, theme: "classic", parity: "balanced" });
      } else {
        const [, generated] = vi.mocked(saveGeneratedTeams).mock.calls[0];
        expect(generated.map(({ autogen }) => autogen?.parity)).toEqual(Array(7).fill("balanced"));
      }
    },
  );
});

describe("LeagueSetupWizard, the playoffs", () => {
  it.each(["allAutogen", "mixed"] as const)("can be four teams with %s", async (teamMode) => {
    const setup = {
      teamMode,
      selectedTeamIds: ["ct_here"],
      managedTeam: { kind: "nobody" },
    } as const;
    openWizard(1, { ...setup, selectedTeamIds: [...setup.selectedTeamIds] });
    expect(await screen.findByRole("radio", { name: "The final" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Four-team playoffs" }));
    expect(screen.getByText(/^The top four play two semifinals/)).toBeInTheDocument();
    for (let step = 0; step < 2; step++) fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(screen.getByText("Four-team playoffs")).toBeInTheDocument();

    await createLeague();
    const store = teamMode === "allAutogen" ? quickStart : createSeason;
    expect(store).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ playoffFormat: FOUR_TEAM_FORMAT }),
    );
  });
});

describe("LeagueSetupWizard, the team to manage", () => {
  it("can be a generated one of all new teams", async () => {
    openWizard(6, { teamMode: "allAutogen", selectedTeamIds: [], managedTeam: null });
    await screen.findByRole("option", { name: "Nobody, just watch" });
    expect(screen.getByTestId("create-season-button")).toBeDisabled();
    expect(options()).toHaveLength(9);
    pick(options()[7]);
    await createLeague();
    expect(quickStart).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ managedTeamIndex: 7, dhEnabled: true }),
    );
    expect(sendEvent).toHaveBeenCalledExactlyOnceWith(
      "league_started",
      expect.objectContaining({ how: "generated" }),
    );
  });

  it("can be a generated one beside the player's own", async () => {
    openWizard(6, { teamMode: "mixed", selectedTeamIds: ["ct_here"], managedTeam: null });
    await screen.findByRole("option", { name: "Nobody, just watch" });
    expect(screen.getByTestId("create-season-button")).toBeDisabled();
    expect(options()).toHaveLength(9);
    pick(options()[7]);
    await createLeague();
    const [input] = vi.mocked(createSeason).mock.calls[0];
    expect(input.userCustomTeamId).toBe("ct_new6");
    expect(input.leagues).toEqual([
      expect.objectContaining({ teamIds: ["ct_here", ...generatedIds(7)], dhEnabled: true }),
    ]);
    expect(sendEvent).toHaveBeenCalledExactlyOnceWith(
      "league_started",
      expect.objectContaining({ how: "picked" }),
    );
  });

  it("goes by the name it will get, once that is known", async () => {
    vi.mocked(namesOfGeneratedTeams).mockImplementation(async (_, generated) =>
      generated.map((_team, i) => `Club ${i} 2`),
    );
    openWizard(6, { teamMode: "allAutogen", selectedTeamIds: [], managedTeam: null });
    expect(await screen.findByRole("option", { name: "Club 0 2" })).toBeEnabled();
  });

  it("can be nobody", async () => {
    openWizard(6, { teamMode: "allAutogen", selectedTeamIds: [], managedTeam: null });
    pick(await screen.findByRole("option", { name: "Nobody, just watch" }));
    expect(managerPicker()).toHaveDisplayValue("Nobody, just watch");
    await createLeague();
    expect(quickStart).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ managedTeamIndex: null }),
    );
  });

  it("asks immediately after Teams when there are no divisions", async () => {
    openWizard(2, { teamMode: "allAutogen", selectedTeamIds: [], managedTeam: null });
    fireEvent.click(await screen.findByTestId("wizard-next-button"));
    expect(options()).toHaveLength(9);
    expect(screen.queryByText(/\bDH\b|Designated/)).toBeNull();
  });
});

describe("LeagueSetupWizard, the season's length", () => {
  it("tracks the chosen format and can go back without clearing it", async () => {
    openWizard(1, { teamMode: "allAutogen", selectedTeamIds: [], managedTeam: null });
    const progress = await screen.findByRole("list", { name: /step 1 of 3, Format/ });
    expect(within(progress).queryByText("Divisions")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "16 teams" }));
    expect(progress).toHaveAccessibleName(/step 1 of 4/);
    expect(within(progress).getByText("Divisions")).toBeVisible();
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(within(progress).getByText("Divisions")).toHaveAttribute("aria-current", "step");
    fireEvent.click(within(progress).getByRole("button", { name: "Format" }));
    expect(screen.getByRole("radio", { name: "16 teams" })).toBeChecked();
  });

  it("creates a season of the chosen length, and says so on the way", async () => {
    openWizard(1, {
      teamMode: "allAutogen",
      selectedTeamIds: [],
      managedTeam: { kind: "nobody" },
    });
    expect(await screen.findByRole("radio", { name: "14 games" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "42 games" }));
    expect(screen.getByRole("radio", { name: "42 games" })).toBeChecked();
    expect(screen.getByText("168 games in all.")).toBeVisible();

    for (let i = 0; i < 2; i++) fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(screen.getByText("8 teams, 42 games each")).toBeVisible();
    await createLeague();
    expect(quickStart).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ format: { preset: "mini", seasonLength: "marathon" } }),
    );
  });

  it("creates a season of 16 teams in two leagues", async () => {
    openWizard(1, { teamMode: "allAutogen", selectedTeamIds: [], managedTeam: null });
    fireEvent.click(await screen.findByRole("radio", { name: "16 teams" }));
    expect(screen.getByRole("radio", { name: "60 games" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "42 games" })).toBeNull();
    expect(screen.getByText("480 games in all.")).toBeVisible();

    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(screen.getByText("16 teams, 60 games each")).toBeVisible();
    expect(screen.getByText("West League: North Division, South Division")).toBeVisible();
    expect(options()).toHaveLength(17);
    expect(managerPicker()).toHaveValue("");
    expect(managerPicker()).toBeRequired();
    const label = options()[11].textContent;
    pick(options()[11]);
    fireEvent.click(screen.getByRole("button", { name: "← Back" }));
    fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(managerPicker()).toHaveDisplayValue(label!);
    await createLeague();
    const [input] = vi.mocked(quickStart).mock.calls[0];
    expect(input.format).toEqual({ preset: "standard", seasonLength: "standard" });
    expect(input.autogenOptions.count).toBe(16);
    expect(input.managedTeamIndex).toBe(11);
  });

  it("goes back to eight teams, and asks again who to manage", async () => {
    openWizard(1, {
      preset: "standard",
      seasonLength: "standard",
      teamMode: "allAutogen",
      selectedTeamIds: [],
      managedTeam: { kind: "generated", index: 12 },
    });
    fireEvent.click(await screen.findByRole("radio", { name: "8 teams" }));
    expect(screen.getByRole("radio", { name: "14 games" })).toBeChecked();
    for (let i = 0; i < 2; i++) fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(options()).toHaveLength(9);
    expect(screen.getByTestId("create-season-button")).toBeDisabled();
  });

  it("keeps the length with the player's own teams", async () => {
    openWizard(6, { seasonLength: "standard", selectedTeamIds: ["ct_here"] });
    await screen.findByTestId("create-season-button");
    await createLeague();
    expect(createSeason).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ preset: "mini", seasonLength: "standard" }),
    );
  });
});

describe("LeagueSetupWizard, divisions", () => {
  const openDivisions = (changes: Partial<WizardState> = {}) =>
    openWizard(3, {
      preset: "standard",
      seasonLength: "standard",
      selectedTeamIds: ["ct_here"],
      managedTeam: { kind: "nobody" },
      ...changes,
    });
  const teamsIn = (league: string, division: string) =>
    within(
      within(screen.getByRole("group", { name: league })).getByRole("group", { name: division }),
    ).getAllByRole("button");
  const namesIn = (league: string, division: string) =>
    teamsIn(league, division).map((button) => button.textContent);
  const status = () => screen.getByTestId("division-swap-status").textContent;
  const rename = (label: string, value: string) =>
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });

  it("swaps two teams, and creates the season with them and the new names", async () => {
    openDivisions();
    await screen.findByRole("button", { name: "Here" });
    const [first] = teamsIn("East League", "North Division");
    const [last] = teamsIn("West League", "South Division");
    const [firstName, lastName] = [first.textContent, last.textContent];

    fireEvent.click(first);
    expect(first).toHaveAttribute("aria-pressed", "true");
    expect(status()).toBe(`${firstName}: now pick a team from another division.`);
    fireEvent.click(last);
    expect(status()).toBe(`${firstName} and ${lastName} traded places.`);
    expect(first).toHaveTextContent(lastName!);
    expect(last).toHaveTextContent(firstName!);
    expect(screen.queryByRole("button", { pressed: true })).toBeNull();

    rename("Name of league 1", "Coast");
    rename("Name of division 1 in league 1", "Harbor");
    const harbor = namesIn("Coast", "Harbor");
    expect(harbor).toHaveLength(4);

    fireEvent.click(screen.getByTestId("wizard-next-button"));
    expect(screen.getByText("Coast: Harbor, South Division")).toBeVisible();
    await createLeague();
    const [{ divisionSetup }] = vi.mocked(createSeason).mock.calls[0];
    expect(Object.values(divisionSetup!.names)).toEqual(["Coast", "Harbor"]);
    expect([...divisionSetup!.order!].sort((x, y) => x - y)).toEqual([...Array(16).keys()]);
  });

  it("lets go of a team, and picks another of the same division instead", async () => {
    openDivisions();
    await screen.findByRole("button", { name: "Here" });
    const before = namesIn("East League", "North Division");
    const [first, second] = teamsIn("East League", "North Division");
    fireEvent.click(first);
    fireEvent.click(second);
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(second).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(second);
    expect(second).toHaveAttribute("aria-pressed", "false");
    expect(namesIn("East League", "North Division")).toEqual(before);
  });

  it("sends the player back when one of the teams is gone", async () => {
    openDivisions({ teamMode: "handpick" });
    await screen.findByRole("button", { name: "← Back" });
    expect(screen.getByText(/exactly 16 teams \(1 selected\)/)).toHaveTextContent(
      "Go back to Teams",
    );
    expect(screen.queryByTestId("redraw-divisions-button")).toBeNull();
    expect(screen.getByTestId("wizard-next-button")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "← Back" }));
    expect(await screen.findByRole("checkbox", { name: "Here" })).toBeChecked();
  });

  it("draws all teams again", async () => {
    openDivisions({ masterSeed: "draw", divisionSetup: { order: null, names: {} } });
    await screen.findByRole("button", { name: "Here" });
    fireEvent.click(screen.getByTestId("redraw-divisions-button"));
    expect(status()).toBe("All teams were drawn again.");
    fireEvent.click(screen.getByTestId("redraw-divisions-button"));
    expect(status()).toBe("All teams were drawn again (2 times).");
    const { divisionSetup } = JSON.parse(sessionStorage.getItem("league_wizard_v1")!);
    expect(divisionSetup.order).toHaveLength(16);
  });

  it("doesn't go on while two leagues share a name", async () => {
    openDivisions();
    await screen.findByRole("button", { name: "Here" });
    rename("Name of league 2", "east league");
    expect(status()).toMatch(/Two leagues can't both be called/);
    expect(screen.getByTestId("wizard-next-button")).toBeDisabled();
    rename("Name of league 2", "");
    expect(screen.getByTestId("wizard-next-button")).toBeEnabled();
    expect(screen.getByPlaceholderText("West League")).toBeVisible();
  });
});
