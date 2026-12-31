import * as React from "react";

import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// No voice catalogue server runs in the component suite.
vi.mock("@blipit/broadcast/components/VoicePackSection", () => ({
  default: () => <div data-testid="broadcast-voices" />,
}));

// It loads all of the announcers. When the last test ends during that, the test run never does.
vi.mock("@blipit/broadcast/booth/classic", () => ({ openClassicBooth: async () => null }));

vi.mock("@shared/utils/rng", () => ({
  getSeed: vi.fn(() => 0xdeadbeef),
  generateFreshSeed: vi.fn(() => 0xdeadbeef),
}));

vi.mock("@feat/saves/components/SaveLimitNotice", () => ({
  default: ({ onOpenSaves }: { onOpenSaves: () => void }) => (
    <button onClick={onOpenSaves}>save limit notice</button>
  ),
}));

vi.mock("@shared/hooks/useCustomTeams", () => ({
  useCustomTeams: vi.fn(() => ({
    teams: [],
    loading: false,
    failed: false,
    createTeam: vi.fn(),
    updateTeam: vi.fn(),
    deleteTeam: vi.fn(),
  })),
}));

const mockOnStartGame = vi.fn();
const mockNavigate = vi.fn();

vi.mock("react-router", async (importOriginal) => {
  const mod = await importOriginal<typeof import("react-router")>();
  return {
    ...mod,
    useOutletContext: vi.fn(() => ({ onStartGame: mockOnStartGame })),
    useNavigate: vi.fn(() => mockNavigate),
  };
});

import * as support from "@blipit/broadcast/support";
import GameControls from "@feat/gameplay/components/GameControls";
import { GameContext } from "@feat/gameplay/context/index";
import * as rngModule from "@shared/utils/rng";

import { makePlayer, makeTeam } from "@test/helpers/customTeams";
import { makeContextValue } from "@test/testHelpers";

import ExhibitionSetupPage from "./index";

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/exhibition/new"]}>
      <Routes>
        <Route path="/exhibition/new" element={<ExhibitionSetupPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ExhibitionSetupPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    // Reset useCustomTeams to empty-teams default so each test is hermetic.
    // (vi.clearAllMocks does NOT reset mockReturnValue overrides.)
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [] as any,
      loading: false,
      failed: false,
      createTeam: vi.fn(),
      updateTeam: vi.fn(),
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });
  });

  it("offers TV again when 3D keeps stopping on this device", async () => {
    vi.spyOn(support, "broadcastSupport").mockReturnValue(null);
    const later = Date.now() + 60_000;
    localStorage.setItem("broadcastPageDeaths", JSON.stringify({ deaths: 2, without: later }));
    const user = userEvent.setup();
    renderPage();
    const tv = screen.getByRole("radio", { name: "TV (3D)" });
    expect(tv).not.toBeChecked();
    expect(screen.getByText(/3D keeps stopping/)).toBeVisible();
    await user.click(tv);
    expect(tv).toBeChecked();
    expect(screen.queryByText(/3D keeps stopping/)).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("broadcastPageDeaths")!).without).toBeUndefined();
  });

  it("keeps the TV picture when commentary changes and restores Radio's field choice", async () => {
    vi.spyOn(support, "broadcastSupport").mockReturnValue(null);
    const user = userEvent.setup();
    renderPage();
    const tv = screen.getByRole("radio", { name: "TV (3D)" });
    const radio = screen.getByRole("radio", { name: "Radio" });
    const voices = screen.getByRole("combobox", { name: "Announcers" });
    expect(tv).toBeChecked();
    expect(voices).toHaveDisplayValue("BlipIt Broadcast");
    expect(Array.from((voices as HTMLSelectElement).options, (option) => option.text)).toEqual([
      "BlipIt Broadcast",
      "Off",
    ]);
    for (const choice of ["off", "radio", "off", "radio"]) {
      await user.selectOptions(voices, choice);
      expect(tv).toBeChecked();
      expect(voices).toHaveValue(choice);
      expect(!!screen.queryByTestId("broadcast-voices")).toBe(choice !== "off");
    }
    await user.click(radio);
    const field = screen.getByRole("checkbox", { name: "Show field" });
    expect(field).toBeChecked();
    expect(voices).toHaveValue("radio");
    expect(localStorage.getItem("gameView")).toBe('"classic"');
    await user.click(field);
    expect(radio).toBeChecked();
    expect(localStorage.getItem("gameView")).toBe('"broadcast"');
    await user.click(tv);
    expect(voices).toHaveValue("radio");
    await user.click(radio);
    expect(screen.getByRole("checkbox", { name: "Show field" })).not.toBeChecked();
    expect(mockOnStartGame).not.toHaveBeenCalled();
  });

  it.each([
    [150, "fast"],
    [0, "instant"],
  ])("preserves legacy speed %i when Radio is chosen before the game", async (speed, pacing) => {
    vi.spyOn(support, "broadcastSupport").mockReturnValue(null);
    localStorage.setItem("speed", JSON.stringify(speed));
    const user = userEvent.setup();
    const page = renderPage();
    await user.click(screen.getByRole("radio", { name: "Radio" }));
    page.unmount();
    const saved = JSON.parse(localStorage.getItem("broadcastSettings")!);
    expect(saved.pacing).toBe(pacing);
    render(
      <GameContext.Provider value={makeContextValue()}>
        <GameControls gameStarted />
      </GameContext.Provider>,
    );
    expect(screen.getByRole("combobox", { name: "Game speed" })).toHaveValue(String(speed));
    expect(localStorage.getItem("speed")).toBe(String(speed));
  });

  it("keeps an explicit pacing preference over the legacy speed during setup", async () => {
    vi.spyOn(support, "broadcastSupport").mockReturnValue(null);
    localStorage.setItem("speed", "0");
    localStorage.setItem("broadcastSettings", JSON.stringify({ pacing: "brisk" }));
    renderPage();
    await userEvent.click(screen.getByRole("radio", { name: "Radio" }));
    expect(JSON.parse(localStorage.getItem("broadcastSettings")!).pacing).toBe("brisk");
  });

  it("preserves legacy speed when commentary changes with partial broadcast settings", async () => {
    vi.spyOn(support, "broadcastSupport").mockReturnValue(null);
    localStorage.setItem("speed", "150");
    localStorage.setItem("broadcastSettings", JSON.stringify({ captions: false }));
    renderPage();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Announcers" }), "off");
    expect(JSON.parse(localStorage.getItem("broadcastSettings")!)).toMatchObject({
      pacing: "fast",
      captions: false,
    });
  });

  it("can mute and restore BlipIt Broadcast during a WebGL fallback without changing the stored TV view", async () => {
    vi.spyOn(support, "broadcastSupport").mockReturnValue("WebGL 2 is unavailable.");
    localStorage.setItem(
      "broadcastSettings",
      JSON.stringify({ watching: "tv", commentary: "radio" }),
    );
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByRole("radio", { name: "TV (3D)" })).toBeDisabled();
    const voices = screen.getByRole("combobox", { name: "Announcers" });
    await user.selectOptions(voices, "off");
    expect(voices).toHaveValue("off");
    await user.selectOptions(voices, "radio");
    expect(voices).toHaveValue("radio");
    expect(screen.getByRole("checkbox", { name: "Show field" })).toBeChecked();
    expect(JSON.parse(localStorage.getItem("broadcastSettings")!)).toMatchObject({
      watching: "tv",
      commentary: "radio",
      announcers: { radio: "radio" },
      muted: { booth: false },
    });
  });

  it.each(["seat", "eyes"])(
    "keeps Radio Off after a reload and the %s view quiet after restoring Radio",
    async (watching) => {
      vi.spyOn(support, "broadcastSupport").mockReturnValue("WebGL 2 is unavailable.");
      localStorage.setItem(
        "broadcastSettings",
        JSON.stringify({
          watching,
          quietView: watching,
          muted: { booth: true },
          announcers: { [watching]: "off", radio: "radio" },
          volumes: { booth: 0.37 },
        }),
      );
      const voices = () => screen.getByRole("combobox", { name: "Announcers" });
      const user = userEvent.setup();
      const first = renderPage();
      expect(voices()).toHaveValue("radio");
      await user.selectOptions(voices(), "off");
      expect(voices()).toHaveValue("off");
      first.unmount();
      const second = renderPage();
      expect(voices()).toHaveValue("off");
      await user.selectOptions(voices(), "radio");
      expect(voices()).toHaveValue("radio");
      second.unmount();
      vi.mocked(support.broadcastSupport).mockReturnValue(null);
      renderPage();
      expect(voices()).toHaveValue("off");
      expect(screen.getByRole("radio", { name: "TV (3D)" })).toBeChecked();
      expect(JSON.parse(localStorage.getItem("broadcastSettings")!)).toMatchObject({
        watching,
        quietView: watching,
        muted: { booth: true },
        announcers: { [watching]: "off", radio: "radio" },
        volumes: { booth: 0.37 },
      });
    },
  );

  it("keeps the seed and Play Ball ahead of optional audio controls in the tab order", async () => {
    vi.spyOn(support, "broadcastSupport").mockReturnValue("WebGL 2 is unavailable.");
    const user = userEvent.setup();
    renderPage();
    screen.getByRole("checkbox", { name: "Show field" }).focus();
    await user.tab();
    expect(screen.getByRole("textbox", { name: "Seed (optional)" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "New seed" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "save limit notice" })).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId("play-ball-button")).toHaveFocus();
    for (const [role, name] of [
      ["link", "Baseball in five minutes"],
      ["button", "Dismiss tip"],
      ["radio", "Day"],
      ["combobox", "Announcers"],
    ]) {
      await user.tab();
      expect(screen.getByRole(role, { name })).toHaveFocus();
    }
    expect(mockOnStartGame).not.toHaveBeenCalled();
  });

  it("starts at Realistic, explains each speed and keeps the choice for the game and next time", async () => {
    const user = userEvent.setup();
    const page = renderPage();
    const speeds = screen.getByRole("radiogroup", { name: "Speed" });
    const hint = screen.getByTestId("speed-hint");
    expect(within(speeds).getByRole("radio", { name: "Realistic" })).toBeChecked();
    const shown = new Set([hint.textContent]);
    for (const name of ["Brisk", "Fast", "Instant"]) {
      await user.click(within(speeds).getByRole("radio", { name }));
      expect(JSON.parse(localStorage.getItem("broadcastSettings")!).pacing).toBe(
        name.toLowerCase(),
      );
      shown.add(hint.textContent);
    }
    expect(shown.size).toBe(4);
    page.unmount();
    renderPage();
    expect(screen.getByRole("radio", { name: "Instant" })).toBeChecked();
  });

  it("shows the speed an older version stored", () => {
    localStorage.setItem("speed", "150");
    renderPage();
    expect(screen.getByRole("radio", { name: "Fast" })).toBeChecked();
  });

  it("says who makes the decisions, and starts with Watch on every visit", async () => {
    const user = userEvent.setup();
    const page = renderPage();
    const hint = () => screen.getByTestId("role-hint");
    expect(screen.getByRole("radio", { name: "Watch only" })).toBeChecked();
    expect(hint()).toHaveTextContent("The computer manages both teams.");
    await user.click(screen.getByRole("radio", { name: "Away (Away)" }));
    expect(hint()).toHaveTextContent("The game asks you to decide for Away.");
    await user.click(screen.getByRole("radio", { name: "Home (Home)" }));
    expect(hint()).toHaveTextContent("The game asks you to decide for Home.");
    page.unmount();
    renderPage();
    expect(screen.getByRole("radio", { name: "Watch only" })).toBeChecked();
  });

  it("dismisses the tip about the count for good, and moves on to Play Ball", async () => {
    const page = renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
    expect(screen.queryByTestId("count-tip")).toBeNull();
    expect(screen.getByTestId("play-ball-button")).toHaveFocus();
    page.unmount();
    renderPage();
    expect(screen.queryByTestId("count-tip")).toBeNull();
  });

  it("renders the exhibition setup page", () => {
    renderPage();
    expect(screen.getByTestId("exhibition-setup-page")).toBeInTheDocument();
  });

  it("shows the save limit notice, which opens the saves page", async () => {
    renderPage();
    await userEvent.click(screen.getByText("save limit notice"));
    expect(mockNavigate).toHaveBeenCalledWith("/saves");
  });

  it("leaves Home to the header and keeps the team shortcut", async () => {
    renderPage();
    expect(screen.queryByRole("button", { name: /back to home/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Go to Manage Teams" }));
    expect(mockNavigate).toHaveBeenCalledWith("/teams");
  });

  it("shows validation error message when no custom teams are available on submit", async () => {
    const user = userEvent.setup();
    renderPage();
    await act(async () => {
      await user.click(screen.getByTestId("play-ball-button"));
    });
    // onStartGame must NOT be called with no custom teams
    expect(mockOnStartGame).not.toHaveBeenCalled();
    // A user-visible error must be rendered — not a silent no-op
    expect(screen.getByTestId("team-validation-error")).toHaveFocus();
    expect(screen.getByTestId("team-validation-error")).toHaveTextContent(
      /create at least two custom teams/i,
    );
  });

  it("custom teams happy path: calls onStartGame with correct custom team payload", async () => {
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    const mockPlayer = (id: string, name: string, position: string) => ({
      id,
      name,
      position,
      batting: { contact: 60, power: 60, speed: 60 },
    });
    const mockPitcher = (id: string, name: string) => ({
      id,
      name,
      role: "SP" as const,
      batting: { contact: 40, power: 40, speed: 40 },
      pitching: { velocity: 60, control: 60, movement: 60 },
    });
    const mockTeam = (id: string, name: string) => ({
      id,
      name,
      city: "Testville",
      abbreviation: name.slice(0, 3).toUpperCase(),
      roster: {
        lineup: [
          mockPlayer(`${id}-p1`, "A One", "C"),
          mockPlayer(`${id}-p2`, "B Two", "1B"),
          mockPlayer(`${id}-p3`, "C Three", "2B"),
          mockPlayer(`${id}-p4`, "D Four", "3B"),
          mockPlayer(`${id}-p5`, "E Five", "SS"),
          mockPlayer(`${id}-p6`, "F Six", "LF"),
          mockPlayer(`${id}-p7`, "G Seven", "CF"),
          mockPlayer(`${id}-p8`, "H Eight", "RF"),
          mockPlayer(`${id}-p9`, "I Nine", "DH"),
        ],
        pitchers: [mockPitcher(`${id}-sp`, "Starter")],
        bench: [],
      },
    });
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [mockTeam("ct_away", "Away Team"), mockTeam("ct_home", "Home Team")] as any,
      loading: false,
      failed: false,
      createTeam: vi.fn(),
      updateTeam: vi.fn(),
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });

    const user = userEvent.setup();
    renderPage();

    const seed = screen.getByTestId("seed-input");
    await user.clear(seed);
    await user.type(seed, "9IX");
    expect(screen.getByRole("radio", { name: "Day" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Night" }));
    await act(async () => {
      await user.click(screen.getByTestId("play-ball-button"));
    });

    expect(mockOnStartGame).toHaveBeenCalledWith(
      expect.objectContaining({
        homeTeam: "ct_home",
        awayTeam: "ct_away",
        timeOfDay: "night",
        seed: "9ix",
        managedTeam: null,
        playerOverrides: expect.objectContaining({
          awayOrder: expect.any(Array),
          homeOrder: expect.any(Array),
        }),
      }),
    );
    // A blank field chooses a seed before navigation so Retry reuses it.
    await user.clear(seed);
    vi.mocked(rngModule.generateFreshSeed).mockReturnValueOnce(42);
    await user.click(screen.getByTestId("play-ball-button"));
    expect(mockOnStartGame).toHaveBeenLastCalledWith(expect.objectContaining({ seed: "16" }));
  });

  it("clicking Go to Manage Teams navigates to /teams", async () => {
    // Default render has zero custom teams — the "Go to Manage Teams" link shows
    const user = userEvent.setup();
    renderPage();
    const manageBtn = screen.getByRole("button", { name: /go to manage teams/i });
    await user.click(manageBtn);
    expect(mockNavigate).toHaveBeenCalledWith("/teams");
  });

  it("shows only eligible starters of the managed club and sends the selected roster index", async () => {
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    const club = (id: string, name: string) =>
      makeTeam({
        id,
        name,
        roster: {
          schemaVersion: 1,
          lineup: (["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"] as const).map(
            (position, i) => makePlayer({ id: id + "-b" + i, position }),
          ),
          bench: [],
          pitchers: (["SP", "RP", "SP/RP"] as const).map((pitchingRole, i) =>
            makePlayer({ id: id + "-p" + i, name: name + " " + i, role: "pitcher", pitchingRole }),
          ),
        },
      });
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [club("ct_away", "Visitors"), club("ct_home", "Hosts")],
      loading: false,
      failed: false,
      createTeam: vi.fn(),
      updateTeam: vi.fn(),
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });
    const user = userEvent.setup();
    renderPage();
    expect(
      within(screen.getByTestId("new-game-custom-away-team-select")).getAllByRole("option"),
    ).toHaveLength(2);
    expect(screen.queryByTestId("starting-pitcher-select")).toBeNull();
    await user.click(screen.getByRole("radio", { name: /away/i }));
    const selector = screen.getByTestId("starting-pitcher-select");
    expect(selector).toBeVisible();
    expect(
      within(selector)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Visitors 0 (SP)", "Visitors 2 (SP/RP)"]);
    await user.selectOptions(selector, "2");
    await user.click(screen.getByTestId("play-ball-button"));
    expect(mockOnStartGame).toHaveBeenCalledWith(
      expect.objectContaining({
        managedTeam: 0,
        playerOverrides: expect.objectContaining({ startingPitcherIdx: [2, 0] }),
      }),
    );
  });

  it("shows 'create more teams' error when exactly one custom team exists", async () => {
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [
        {
          id: "ct_solo",
          name: "Solo Team",
          city: "",
          abbreviation: "SOL",
          roster: { lineup: [], pitchers: [], bench: [] },
        },
      ] as any,
      loading: false,
      failed: false,
      createTeam: vi.fn(),
      updateTeam: vi.fn(),
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });

    const user = userEvent.setup();
    renderPage();

    await act(async () => {
      await user.click(screen.getByTestId("play-ball-button"));
    });

    expect(mockOnStartGame).not.toHaveBeenCalled();
    expect(screen.getByTestId("team-validation-error")).toHaveTextContent(
      /create at least two custom teams/i,
    );
  });

  it("self-matchup is blocked — shows validation error when home and away teams are the same", async () => {
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    const makeValidTeam = (id: string, name: string) => ({
      id,
      name,
      city: "",
      abbreviation: name.slice(0, 3).toUpperCase(),
      roster: {
        lineup: [
          {
            id: `${id}-p1`,
            name: "A",
            position: "C",
            batting: { contact: 60, power: 60, speed: 60 },
          },
          {
            id: `${id}-p2`,
            name: "B",
            position: "1B",
            batting: { contact: 60, power: 60, speed: 60 },
          },
          {
            id: `${id}-p3`,
            name: "C",
            position: "2B",
            batting: { contact: 60, power: 60, speed: 60 },
          },
          {
            id: `${id}-p4`,
            name: "D",
            position: "3B",
            batting: { contact: 60, power: 60, speed: 60 },
          },
          {
            id: `${id}-p5`,
            name: "E",
            position: "SS",
            batting: { contact: 60, power: 60, speed: 60 },
          },
          {
            id: `${id}-p6`,
            name: "F",
            position: "LF",
            batting: { contact: 60, power: 60, speed: 60 },
          },
          {
            id: `${id}-p7`,
            name: "G",
            position: "CF",
            batting: { contact: 60, power: 60, speed: 60 },
          },
          {
            id: `${id}-p8`,
            name: "H",
            position: "RF",
            batting: { contact: 60, power: 60, speed: 60 },
          },
          {
            id: `${id}-p9`,
            name: "I",
            position: "DH",
            batting: { contact: 60, power: 60, speed: 60 },
          },
        ],
        pitchers: [
          {
            id: `${id}-sp`,
            name: "Starter",
            role: "SP" as const,
            batting: { contact: 40, power: 40, speed: 40 },
            pitching: { velocity: 60, control: 60, movement: 60 },
          },
        ],
        bench: [],
      },
    });
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [makeValidTeam("ct_away", "Away Team"), makeValidTeam("ct_home", "Home Team")] as any,
      loading: false,
      failed: false,
      createTeam: vi.fn(),
      updateTeam: vi.fn(),
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });

    const user = userEvent.setup();
    renderPage();

    // Change the home select to match the away team (ct_away), creating a self-matchup.
    const homeSelect = screen.getByTestId("new-game-custom-home-team-select");
    await user.selectOptions(homeSelect, "ct_away");

    // Proactive inline warning appears immediately — before any submit attempt.
    expect(screen.getByTestId("team-validation-error")).toHaveTextContent(
      /away and home teams must be different/i,
    );
    // Play Ball is disabled proactively.
    expect(screen.getByTestId("play-ball-button")).toBeDisabled();
    expect(mockOnStartGame).not.toHaveBeenCalled();
  });

  it("self-matchup: warning clears and Play Ball re-enables when different teams are selected", async () => {
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    const makeValidTeam = (id: string, name: string) => ({
      id,
      name,
      city: "",
      abbreviation: name.slice(0, 3).toUpperCase(),
      roster: {
        lineup: ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"].map((pos, i) => ({
          id: `${id}-p${i}`,
          name: String.fromCharCode(65 + i),
          position: pos,
          batting: { contact: 60, power: 60, speed: 60 },
        })),
        pitchers: [
          {
            id: `${id}-sp`,
            name: "Starter",
            role: "SP" as const,
            batting: { contact: 40, power: 40, speed: 40 },
            pitching: { velocity: 60, control: 60, movement: 60 },
          },
        ],
        bench: [],
      },
    });
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [makeValidTeam("ct_away", "Away Team"), makeValidTeam("ct_home", "Home Team")] as any,
      loading: false,
      failed: false,
      createTeam: vi.fn(),
      updateTeam: vi.fn(),
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });

    const user = userEvent.setup();
    renderPage();

    // Force same team → warning appears.
    const homeSelect = screen.getByTestId("new-game-custom-home-team-select");
    await user.selectOptions(homeSelect, "ct_away");
    expect(screen.getByTestId("team-validation-error")).toBeInTheDocument();
    expect(screen.getByTestId("play-ball-button")).toBeDisabled();

    // Switch home back to ct_home → warning clears, button re-enables.
    await user.selectOptions(homeSelect, "ct_home");
    expect(screen.queryByTestId("team-validation-error")).not.toBeInTheDocument();
    expect(screen.getByTestId("play-ball-button")).not.toBeDisabled();
  });

  it("managed team with no SP-eligible pitchers shows validation error", async () => {
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    const POSITIONS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
    const makeTeamRpOnly = (id: string, name: string) => ({
      id,
      name,
      city: "",
      abbreviation: name.slice(0, 3).toUpperCase(),
      roster: {
        lineup: POSITIONS.map((pos, i) => ({
          id: `${id}-p${i}`,
          name: `Player${i}`,
          position: pos,
          batting: { contact: 60, power: 60, speed: 60 },
        })),
        // pitchingRole: "RP" makes this pitcher NOT SP-eligible.
        // getSpEligiblePitchers only includes pitchers with pitchingRole "SP", "SP/RP", or absent.
        pitchers: [
          {
            id: `${id}-rp`,
            name: "Reliever",
            role: "pitcher" as const,
            pitchingRole: "RP" as const,
            batting: { contact: 40, power: 40, speed: 40 },
            pitching: { velocity: 60, control: 60, movement: 60 },
          },
        ],
        bench: [],
      },
    });
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [
        makeTeamRpOnly("ct_away", "Away Team"),
        makeTeamRpOnly("ct_home", "Home Team"),
      ] as any,
      loading: false,
      failed: false,
      createTeam: vi.fn(),
      updateTeam: vi.fn(),
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });

    const user = userEvent.setup();
    renderPage();

    // Select "Away" as the managed team.
    const awayRadio = screen.getByRole("radio", { name: /away/i });
    await user.click(awayRadio);

    await act(async () => {
      await user.click(screen.getByTestId("play-ball-button"));
    });

    expect(mockOnStartGame).not.toHaveBeenCalled();
    expect(screen.getByTestId("team-validation-error")).toHaveTextContent(
      /no sp-eligible pitchers/i,
    );
  });

  it("calls generateFreshSeed on mount to auto-populate the seed input", () => {
    const { generateFreshSeed } = rngModule as any;
    renderPage();
    expect(generateFreshSeed).toHaveBeenCalled();
    const seedInput = screen.getByTestId("seed-input") as HTMLInputElement;
    // The seed input is pre-filled with the generated seed in base36
    expect(seedInput.value).toBe((0xdeadbeef).toString(36));
  });

  it("does not call getSeed — uses generateFreshSeed instead", () => {
    renderPage();
    // getSeed is no longer called on mount (replaced by generateFreshSeed)
    const { getSeed } = rngModule as any;
    expect(getSeed).not.toHaveBeenCalled();
  });

  it("says that the teams could not be read, instead of asking for new ones", async () => {
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [],
      loading: false,
      failed: true,
      createTeam: vi.fn(),
      updateTeam: vi.fn(),
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });
    renderPage();
    expect(screen.getByTestId("could-not-read")).toHaveTextContent("Your teams could not be read");
    expect(screen.queryByText(/No custom teams yet/)).toBeNull();
    await userEvent.click(screen.getByTestId("play-ball-button"));
    expect(screen.getByText("Your teams could not be read. Try again first.")).toBeVisible();
    expect(mockOnStartGame).not.toHaveBeenCalled();
  });
});
