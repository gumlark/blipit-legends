import "fake-indexeddb/auto";

import * as React from "react";

import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";

import { getDb } from "@storage/db";
import type { SeasonRecord } from "@storage/types";
import { clearDrafts } from "@test/clearDrafts";
import { makePlayer } from "@test/helpers/customTeams";
import { rowOf, setScreen } from "@test/helpers/teamEditor";

import ManageTeamsScreen from ".";

const nameField = () => screen.findByTestId<HTMLInputElement>("custom-team-name-input");
const cardOf = async (name: string) =>
  (await screen.findByText(name)).closest<HTMLElement>("[data-testid=custom-team-list-item]")!;

const makeTeam = (name: string, completeRoster = false) => {
  const positions = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"] as const;
  const lineup = completeRoster
    ? positions.map((position, index) =>
        makePlayer({
          id: index === 0 ? `p_${name}` : `p_${name}_${index}`,
          name: index === 0 ? `${name} Player` : `${name} Player ${index + 1}`,
          position,
        }),
      )
    : [makePlayer({ id: `p_${name}`, name: `${name} Player` })];
  return CustomTeamStore.createCustomTeam({
    name,
    abbreviation: name.slice(0, 3).toUpperCase(),
    roster: {
      lineup,
      pitchers: completeRoster ? [makePlayer({ role: "pitcher", name: `${name} Starter` })] : [],
    },
  });
};

const startSeason = async (teamId: string) =>
  (await getDb()).seasons.insert({
    id: "s_lock",
    name: "Spring",
    status: "active",
    leagues: [{ id: "l", name: "L", teamIds: [teamId] }],
  } as unknown as SeasonRecord);

const openAt = (path: string) => {
  const element = <ManageTeamsScreen />;
  const router = createMemoryRouter(
    [
      { path: "/teams", element },
      { path: "/teams/new", element },
      { path: "/teams/:teamId/edit", element },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
};

beforeEach(async () => {
  setScreen(false);
  clearDrafts();
  for (const { id } of await CustomTeamStore.listCustomTeams({ includeArchived: true }))
    await CustomTeamStore.deleteCustomTeam(id);
});

it("keeps two teams apart when the browser's history goes from one to the other", async () => {
  const [otters, bears] = [await makeTeam("Otters"), await makeTeam("Bears")];
  const router = openAt(`/teams/${otters}/edit?part=name`);
  expect((await nameField()).value).toBe("Otters");
  await act(() => router.navigate(`/teams/${bears}/edit?part=name`));
  expect((await nameField()).value).toBe("Bears");
});

it("shows on the list which teams are in a season and which ones the game made", async () => {
  const [otters] = [await makeTeam("Otters"), await makeTeam("Bears")];
  await CustomTeamStore.createCustomTeam({
    name: "Rockets",
    roster: { lineup: [makePlayer({ id: "p_rockets", name: "Rocket Player" })], pitchers: [] },
    autogen: { version: 1, theme: "classic", parity: "balanced", baseSeed: "s" },
  });
  const season = await startSeason(otters);
  onTestFinished(async () => void (await season.remove()));
  openAt("/teams");
  const locked = within(await cardOf("Otters"));
  expect(await locked.findByText(/In a season. Its names and players can’t change/)).toBeVisible();
  expect(locked.queryByText("Auto")).toBeNull();
  expect(locked.queryByTestId("custom-team-fill-button")).toBeNull();
  const free = within(await cardOf("Bears"));
  expect(free.queryByTestId("custom-team-locked")).toBeNull();
  expect(await free.findByTestId("custom-team-fill-button")).toBeVisible();
  expect(within(await cardOf("Rockets")).getByText("Auto")).toBeVisible();
});

it("shows the lock of a season that began in another tab once a change is refused", async () => {
  const otters = await makeTeam("Otters");
  openAt("/teams");
  const card = within(await cardOf("Otters"));
  const fill = await card.findByTestId("custom-team-fill-button");
  const season = await startSeason(otters);
  onTestFinished(async () => void (await season.remove()));
  fireEvent.click(fill);
  expect(await card.findByTestId("custom-team-locked")).toBeVisible();
  expect(card.getByRole("alert")).toHaveTextContent("playing in a league right now");
  expect(card.queryByTestId("custom-team-fill-button")).toBeNull();
});

it("shows on the list which work isn't saved yet, and goes back to that team", async () => {
  const otters = await makeTeam("Otters");
  openAt(`/teams/${otters}/edit`);
  fireEvent.click(await screen.findByTestId("team-step-name"));
  fireEvent.change(await nameField(), { target: { value: "Big Otters" } });
  fireEvent.click(await screen.findByTestId("manage-teams-editor-back-button"));
  const card = within(await cardOf("Otters"));
  expect(card.getByText(/changes you haven’t saved/)).toBeVisible();
  expect(card.getByRole("button", { name: "Edit Otters" })).toHaveFocus();
});

it("shows the renamed team after saving from the second page of a search", async () => {
  for (const city of ["Port", "Bend", "Pine", "Hill", "Lake", "Bay", "Glen", "Mill", "Oak"]) {
    await makeTeam(`${city} Foxes`, true);
  }
  openAt("/teams");
  fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "Foxes" } });
  fireEvent.click(screen.getByRole("button", { name: /Next/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Edit .* Foxes$/ }));
  fireEvent.click(await screen.findByTestId("team-step-name"));
  fireEvent.change(await nameField(), { target: { value: "Herons" } });
  fireEvent.click(screen.getByTestId("custom-team-save-button"));

  const message = await screen.findByTestId("team-saved-message", {}, { timeout: 5000 });
  expect(await screen.findByRole("button", { name: "Edit Herons" })).toBeVisible();
  expect(message).toHaveTextContent("Herons is saved.");
  expect(message).toHaveFocus();
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(screen.getByText("1 of 2")).toBeVisible();
});

it("saves player edits made locally in the team editor", async () => {
  const otters = await makeTeam("Otters", true);
  openAt(`/teams/${otters}/edit`);
  await screen.findByTestId("roster-switch-lineup");
  fireEvent.click(rowOf("Otters Player"));
  fireEvent.change(await screen.findByTestId("custom-team-player-number-input"), {
    target: { value: "77" },
  });
  fireEvent.click(screen.getByTestId("custom-team-player-done"));
  fireEvent.click(screen.getByTestId("custom-team-save-button"));
  // The players are stored before the team is, so the message says when all of it is there.
  expect(await screen.findByTestId("team-saved-message")).toBeInTheDocument();
  expect((await CustomTeamStore.getCustomTeam(otters))?.roster.lineup[0]?.jerseyNumber).toBe(77);
});

it("opens a team with what was just saved, however long the list takes to be read again", async () => {
  const otters = await makeTeam("Otters", true);
  openAt(`/teams/${otters}/edit`);
  await screen.findByTestId("roster-switch-lineup");
  fireEvent.click(rowOf("Otters Player"));
  fireEvent.change(await screen.findByTestId("custom-team-player-number-input"), {
    target: { value: "77" },
  });
  fireEvent.click(screen.getByTestId("custom-team-player-done"));

  const readTeams = CustomTeamStore.listCustomTeams.bind(CustomTeamStore);
  let finishReading = () => {};
  const isAllowed = new Promise<void>((resolve) => (finishReading = resolve));
  const list = vi.spyOn(CustomTeamStore, "listCustomTeams").mockImplementation(async (options) => {
    await isAllowed;
    return readTeams(options);
  });
  onTestFinished(() => list.mockRestore());
  fireEvent.click(screen.getByTestId("custom-team-save-button"));
  fireEvent.click(await screen.findByRole("button", { name: "Edit Otters" }));
  expect(await screen.findByText("Loading team…")).toBeVisible();
  expect(screen.queryByTestId("custom-team-save-button")).toBeNull();

  await act(async () => finishReading());
  await screen.findByTestId("roster-switch-lineup");
  fireEvent.click(rowOf("Otters Player"));
  expect(await screen.findByTestId("custom-team-player-number-input")).toHaveValue("77");
});

it("offers to go on with a new team that isn't saved", async () => {
  openAt("/teams/new");
  fireEvent.change(await nameField(), { target: { value: "Herons" } });
  fireEvent.click(screen.getByTestId("manage-teams-editor-back-button"));
  expect(await screen.findByRole("button", { name: "Continue your new team" })).toHaveFocus();
});

it("gives focus to the next team after one is deleted", async () => {
  await makeTeam("Otters");
  await makeTeam("Bears");
  openAt("/teams");
  const button = await screen.findByRole("button", { name: "Delete Otters" });
  await waitFor(() => expect(button).toBeEnabled());
  vi.useFakeTimers({ toFake: ["Date"] });
  fireEvent.click(button);
  vi.setSystemTime(Date.now() + 1000);
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  vi.useRealTimers();
  expect(await screen.findByText("Otters is deleted.")).toBeInTheDocument();
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Edit Bears" })).toHaveFocus());
});

it("hides a team that has played, keeps it, and brings it back", async () => {
  const [otters] = [await makeTeam("Otters"), await makeTeam("Bears")];
  const db = await getDb();
  const played = await db.seasonTeams.insert({
    ...{ id: "st_otters", seasonId: "s_old", leagueId: "l", customTeamId: otters },
    ...{ rosterSnapshot: {}, wins: 1, losses: 0, ties: 0, runDifferential: 3 },
  });
  onTestFinished(async () => void (await played.remove()));
  openAt("/teams");
  fireEvent.click(await screen.findByRole("button", { name: "Hide Otters" }));
  fireEvent.click(screen.getByTestId("confirm-window-go-ahead"));

  const hidden = within(await screen.findByTestId("hidden-teams"));
  expect(hidden.getByText("Otters")).toBeVisible();
  expect(screen.getByText("Otters is hidden.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: "Edit Bears" })).toHaveFocus());
  expect(screen.queryByRole("button", { name: "Edit Otters" })).toBeNull();
  expect((await CustomTeamStore.getCustomTeam(otters))!.roster.lineup).toHaveLength(1);

  fireEvent.click(hidden.getByRole("button", { name: "Bring back Otters" }));
  expect(await screen.findByRole("button", { name: "Edit Otters" })).toBeVisible();
  expect(screen.queryByTestId("hidden-teams")).toBeNull();
  expect(screen.getByRole("heading", { name: "Manage Teams" })).toHaveFocus();
});

it("takes a team off the page that was deleted in another tab when Hide is pressed", async () => {
  const [otters] = [await makeTeam("Otters"), await makeTeam("Bears")];
  const hide = vi
    .spyOn(CustomTeamStore, "listTeamsWithHistory")
    .mockResolvedValue(new Set([otters]));
  onTestFinished(() => hide.mockRestore());
  openAt("/teams");
  const button = await screen.findByRole("button", { name: "Hide Otters" });
  const db = await getDb();
  const gone = vi.spyOn(CustomTeamStore, "setTeamHidden").mockImplementationOnce(async (id) => {
    await db.teams.findOne(id).remove();
    gone.mockRestore();
    return CustomTeamStore.setTeamHidden(id, true);
  });
  fireEvent.click(button);
  fireEvent.click(screen.getByTestId("confirm-window-go-ahead"));
  expect(await screen.findByText(/It may have been deleted in another tab/)).toBeVisible();
  expect(screen.getByRole("heading", { name: "Manage Teams" })).toHaveFocus();
  await waitFor(() => expect(screen.queryByText("Otters")).toBeNull());
});

it("says so when a hidden team to bring back was deleted in another tab", async () => {
  const otters = await makeTeam("Otters");
  await CustomTeamStore.setTeamHidden(otters, true);
  openAt("/teams");
  const button = await screen.findByRole("button", { name: "Bring back Otters" });
  await (await getDb()).teams.findOne(otters).remove();
  fireEvent.click(button);
  expect(await screen.findByText(/It may have been deleted in another tab/)).toBeVisible();
  expect(screen.getByRole("heading", { name: "Manage Teams" })).toHaveFocus();
  await waitFor(() => expect(screen.queryByTestId("hidden-teams")).toBeNull());
});

it("says that a hidden team has the name, and how to get it back", async () => {
  await CustomTeamStore.setTeamHidden(await makeTeam("Otters"), true);
  openAt(`/teams/${await makeTeam("Bears", true)}/edit?part=name`);
  fireEvent.change(await nameField(), { target: { value: "Otters" } });
  // The editor reads the names in use for itself, and until then the store refuses the name.
  await waitFor(() => {
    fireEvent.click(screen.getByTestId("custom-team-save-button"));
    expect(
      screen.getByRole("button", { name: /You have a hidden team called Otters/ }),
    ).toBeVisible();
  });
});

it("says that a hidden team is saved, and gives focus to the title when leaving it", async () => {
  const otters = await makeTeam("Otters");
  await CustomTeamStore.setTeamHidden(otters, true);
  const router = openAt("/teams");
  await screen.findByTestId("hidden-teams");
  await act(() => router.navigate("/teams", { state: { savedTeamId: otters } }));
  expect(await screen.findByTestId("team-saved-message")).toHaveTextContent(
    "Otters is saved, and still hidden.",
  );
  expect(screen.queryByTestId("team-saved-play-button")).toBeNull();
  await act(() => router.navigate("/teams", { state: { returnTo: `edit-team-${otters}` } }));
  expect(screen.getByRole("heading", { name: "Manage Teams" })).toHaveFocus();
});

it("fills a short team to 26 on one press and keeps who was there", async () => {
  await makeTeam("Otters");
  openAt("/teams");
  const card = within(await cardOf("Otters"));
  expect(card.getByText("25 players short, no backup catcher")).toBeVisible();
  fireEvent.click(await card.findByRole("button", { name: "Fill to 26 · Otters" }));

  expect(await screen.findByTestId("team-filled-message")).toHaveTextContent(
    "Otters now has 26 players, and 25 of them are new.",
  );
  await vi.waitFor(() => expect(screen.queryByTestId("custom-team-fill-button")).toBeNull());
  expect(screen.getByRole("button", { name: "Edit Otters" })).toHaveFocus();
  const [otters] = await CustomTeamStore.listCustomTeams();
  expect(otters.roster.lineup[0].name).toBe("Otters Player");
});

it("leaves filling to the editor while a team has changes that aren't saved", async () => {
  const otters = await makeTeam("Otters");
  openAt(`/teams/${otters}/edit?part=name`);
  fireEvent.change(await nameField(), { target: { value: "Big Otters" } });
  fireEvent.click(await screen.findByTestId("manage-teams-editor-back-button"));
  const card = within(await cardOf("Otters"));
  expect(card.getByText("25 players short, no backup catcher")).toBeVisible();
  expect(card.queryByTestId("custom-team-fill-button")).toBeNull();
});
