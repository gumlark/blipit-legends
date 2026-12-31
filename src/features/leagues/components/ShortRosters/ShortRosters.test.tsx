import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { fillTeam } from "@feat/customTeams/storage/fillTeam";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { rosterOf } from "@test/helpers/customTeams";

import ShortRosters from ".";
import { type LeagueRoster, leagueRosters } from "./leagueRosters";

vi.mock(import("@feat/customTeams/storage/customTeamStore"), () => ({
  CustomTeamStore: {} as typeof CustomTeamStore,
}));
vi.mock(import("@feat/customTeams/storage/fillTeam"), () => ({ fillTeam: vi.fn() }));
vi.mock(import("@feat/customTeams/components/CustomTeamEditor/keptDraft"), () => ({
  readDraft: vi.fn((id) => (id === "drafted" ? ({} as never) : null)),
}));
vi.mock(import("./leagueRosters"), async (importOriginal) => ({
  ...(await importOriginal()),
  leagueRosters: vi.fn(),
}));
// It ignores presses in its first moments, so that nobody answers by accident.
vi.mock(import("@shared/components/ConfirmWindow/useQuestionWindow"), () => ({
  useQuestionWindow: () => ({
    windowProps: { open: true } as never,
    focusRef: { current: null },
    unlessTooSoon: (action) => action as never,
  }),
}));

const team = (id: string, pitchers?: number, hitters?: number): LeagueRoster => ({
  id,
  name: `Team ${id}`,
  updatedAt: "",
  roster: rosterOf(id, pitchers, hitters),
});

const onGoAhead = vi.fn();
const show = (...teams: LeagueRoster[]) =>
  render(
    <MemoryRouter>
      <ShortRosters teams={teams} goAhead="Play season 2" onGoAhead={onGoAhead} onClose={vi.fn()} />
    </MemoryRouter>,
  );
const button = (name: string) => screen.queryByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name)!);
const filledTeams = () => vi.mocked(fillTeam).mock.calls.map(([, id]) => id);

describe("ShortRosters", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fillTeam).mockResolvedValue(5);
  });

  it("fills every short team, leaves full ones alone and starts", async () => {
    vi.mocked(leagueRosters).mockResolvedValue([team("a"), team("b"), team("full")]);
    show(team("a", 8), team("b", 8), team("full"));
    press("Fill every roster");
    await waitFor(() => expect(onGoAhead).toHaveBeenCalledOnce());
    expect(filledTeams()).toEqual(["a", "b"]);
  });

  it("starts as it is, unless a team can't play at all", () => {
    const { unmount } = show(team("a", 8));
    press("Play as is");
    expect(onGoAhead).toHaveBeenCalledOnce();
    expect(fillTeam).not.toHaveBeenCalled();
    unmount();

    show(team("empty", 0));
    expect(button("Play as is")).toBeNull();
    press("Choose by team");
    expect(button("Play season 2")).toBeDisabled();
  });

  it("fills one team, and says in its row that it has everybody", async () => {
    vi.mocked(leagueRosters).mockResolvedValue([team("a"), team("b", 8)]);
    show(team("a", 8), team("b", 8));
    press("Choose by team");
    press("Fill Team a to 26");
    expect(await screen.findByText("Has all 26 players")).toBeInTheDocument();
    expect(filledTeams()).toEqual(["a"]);
    expect(button("Fill Team a to 26")).toBeNull();
    expect(button("Fill Team b to 26")).toBeEnabled();
    expect(onGoAhead).not.toHaveBeenCalled();
  });

  it("shows why a team wasn't filled, and doesn't start", async () => {
    const short = [team("a", 8)];
    vi.mocked(leagueRosters).mockResolvedValue(short);
    vi.mocked(fillTeam).mockRejectedValue(new Error("This team is playing in a league."));
    show(...short);
    press("Fill every roster");
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    expect(onGoAhead).not.toHaveBeenCalled();
  });

  it("never fills a team whose page has unsaved changes", async () => {
    const short = [team("drafted", 8)];
    vi.mocked(leagueRosters).mockResolvedValue(short);
    show(...short);
    press("Fill every roster");
    expect(await screen.findByText("Has changes you haven’t saved")).toBeInTheDocument();
    expect(fillTeam).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Edit Team drafted" })).toHaveAttribute(
      "href",
      "/teams/drafted/edit",
    );
  });
});
