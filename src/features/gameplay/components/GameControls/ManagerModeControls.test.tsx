import * as React from "react";

import { EngineContext, EngineGameContext } from "@feat/gameplay/context/engine";
import { GameContext } from "@feat/gameplay/context/index";
import * as presentation from "@feat/gameplay/context/presentation";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { makeIdleEngine, someNewGame } from "@test/helpers/engine";
import { makeContextValue } from "@test/testHelpers";

vi.mock("@shared/hooks/useTeamWithRoster", () => ({
  useTeamWithRoster: vi.fn().mockReturnValue(null),
}));

import ManagerModeControls from "./ManagerModeControls";

vi.mock("@feat/customTeams/storage/customTeamStore", () => ({
  CustomTeamStore: {
    getCustomTeam: vi.fn().mockResolvedValue(null),
    listCustomTeams: vi.fn().mockResolvedValue([]),
    createCustomTeam: vi.fn().mockResolvedValue("ct_test"),
    updateCustomTeam: vi.fn().mockResolvedValue(undefined),
    deleteCustomTeam: vi.fn().mockResolvedValue(undefined),
    archiveCustomTeam: vi.fn().mockResolvedValue(undefined),
    unarchiveCustomTeam: vi.fn().mockResolvedValue(undefined),
  },
  makeCustomTeamStore: vi.fn(),
}));

const noop = () => {};

/** Wraps the component with a minimal GameContext (the strategy picker and substitutions read it). */
const renderWithContext = (ui: React.ReactElement) =>
  render(<GameContext.Provider value={makeContextValue()}>{ui}</GameContext.Provider>);

describe("ManagerModeControls", () => {
  const defaultProps = {
    managerMode: false,
    strategy: "balanced" as const,
    managedTeam: 0 as const,
    teams: ["Yankees", "Red Sox"],
    notifPermission: "granted" as NotificationPermission,
    onManagerModeChange: noop,
    onStrategyChange: noop,
    onManagedTeamChange: noop,
    onRequestNotifPermission: noop,
  };

  it("holds the next pitch, hides future information and returns focus after calling off a bunt", async () => {
    const user = userEvent.setup();
    const release = vi.fn();
    const hold = vi.fn(() => release);
    const gate = vi.spyOn(presentation, "usePresentationGate");
    const dispatch = vi.fn();
    const buntSign = vi.fn((_game: unknown, side: number) => ({
      active: dispatch.mock.calls.length === 1,
      detail: "Bunt for Casey next pitch",
      action: { type: "engine_bunt_sign", payload: { side } },
    }));
    const ui = (managerMode: boolean) => (
      <GameContext.Provider value={{ ...makeContextValue(), dispatch }}>
        <EngineContext.Provider value={makeIdleEngine({ buntSign })}>
          <EngineGameContext.Provider value={someNewGame}>
            <ManagerModeControls {...defaultProps} managerMode={managerMode} gameStarted />
          </EngineGameContext.Provider>
        </EngineContext.Provider>
      </GameContext.Provider>
    );
    const ready = { ready: true, open: true, held: true, instant: false, attach: noop, hold };
    try {
      gate.mockReturnValue({ ...ready, ready: false, open: false, playing: true });
      const { rerender } = render(ui(false));
      expect(screen.queryByRole("button", { name: "Bunt" })).toBeNull();
      rerender(ui(true));
      const opener = screen.getByRole("button", { name: "Bunt" });
      opener.focus();
      await user.keyboard("{Enter}");
      expect(hold).toHaveBeenCalledTimes(1);
      expect(buntSign).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Call bunt" })).toBeDisabled();
      gate.mockReturnValue(ready);
      rerender(ui(true));
      expect(screen.getByRole("status")).toHaveTextContent(/Casey next pitch/);
      await user.tab();
      await user.keyboard(" ");
      expect(dispatch).toHaveBeenCalledWith({ type: "engine_bunt_sign", payload: { side: 0 } });
      rerender(ui(true));
      expect(screen.getByRole("button", { name: "Cancel bunt" })).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(dispatch).toHaveBeenCalledTimes(2);
      rerender(ui(true));
      await user.keyboard("{Escape}");
      expect(opener).toHaveFocus();
      expect(release).toHaveBeenCalledTimes(1);
      await user.click(opener);
      rerender(ui(false));
      expect(release).toHaveBeenCalledTimes(2);
    } finally {
      gate.mockRestore();
    }
  });

  it("renders Manager Mode checkbox", () => {
    renderWithContext(<ManagerModeControls {...defaultProps} />);
    expect(screen.getByRole("checkbox")).toBeTruthy();
    expect(screen.getByText(/manager mode/i)).toBeTruthy();
  });

  it("does not show team/strategy selects when managerMode is false", () => {
    renderWithContext(<ManagerModeControls {...defaultProps} managerMode={false} />);
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("shows the team and strategy pickers when managerMode is true", () => {
    renderWithContext(<ManagerModeControls {...defaultProps} managerMode={true} />);
    expect(screen.getByRole("combobox", { name: "Team" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Strategy: Balanced/ })).toBeTruthy();
  });

  it("renders team names in the team selector", () => {
    renderWithContext(<ManagerModeControls {...defaultProps} managerMode={true} />);
    expect(screen.getByText("Yankees")).toBeTruthy();
    expect(screen.getByText("Red Sox")).toBeTruthy();
  });

  it("offers all 5 strategies", async () => {
    const onStrategyChange = vi.fn();
    renderWithContext(
      <ManagerModeControls
        {...defaultProps}
        managerMode={true}
        onStrategyChange={onStrategyChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Strategy: Balanced/ }));
    for (const name of ["Balanced", "Aggressive", "Patient", "Contact", "Power"])
      expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /^Power/ }));
    expect(onStrategyChange).toHaveBeenCalledWith("power");
  });

  it("calls onManagerModeChange when checkbox toggled", async () => {
    const onChange = vi.fn();
    renderWithContext(<ManagerModeControls {...defaultProps} onManagerModeChange={onChange} />);
    await userEvent.click(screen.getByRole("checkbox"));
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("shows the badge as on when notifPermission is granted", () => {
    renderWithContext(
      <ManagerModeControls {...defaultProps} managerMode={true} notifPermission="granted" />,
    );
    expect(screen.getByTestId("notif-permission-badge")).toHaveTextContent("Notifications on");
  });

  it("shows blocked badge when notifPermission is denied", () => {
    renderWithContext(
      <ManagerModeControls {...defaultProps} managerMode={true} notifPermission="denied" />,
    );
    expect(screen.getByText(/blocked/i)).toBeTruthy();
  });

  it("shows click-to-enable badge when notifPermission is default", () => {
    renderWithContext(
      <ManagerModeControls {...defaultProps} managerMode={true} notifPermission="default" />,
    );
    expect(screen.getByText(/click to enable/i)).toBeTruthy();
  });

  it("calls onRequestNotifPermission when click-to-enable badge is clicked", async () => {
    const onRequest = vi.fn();
    renderWithContext(
      <ManagerModeControls
        {...defaultProps}
        managerMode={true}
        notifPermission="default"
        onRequestNotifPermission={onRequest}
      />,
    );
    await userEvent.click(screen.getByText(/click to enable/i));
    expect(onRequest).toHaveBeenCalledOnce();
  });

  it("does not show notification badge when notifPermission is unavailable", () => {
    renderWithContext(
      <ManagerModeControls {...defaultProps} managerMode={true} notifPermission="unavailable" />,
    );
    expect(screen.queryByText("on")).toBeNull();
    expect(screen.queryByText(/blocked/)).toBeNull();
    expect(screen.queryByText(/click to enable/)).toBeNull();
  });

  it("shows substitution button when managerMode is true, gameStarted is true, and gameOver is false", () => {
    renderWithContext(
      <ManagerModeControls
        {...defaultProps}
        managerMode={true}
        gameStarted={true}
        gameOver={false}
      />,
    );
    expect(screen.getByRole("button", { name: /substitution/i })).toBeTruthy();
  });

  it("hides substitution button when gameStarted is false", () => {
    renderWithContext(
      <ManagerModeControls
        {...defaultProps}
        managerMode={true}
        gameStarted={false}
        gameOver={false}
      />,
    );
    expect(screen.queryByRole("button", { name: /substitution/i })).toBeNull();
  });

  it("hides substitution button when gameOver is true", () => {
    renderWithContext(
      <ManagerModeControls
        {...defaultProps}
        managerMode={true}
        gameStarted={true}
        gameOver={true}
      />,
    );
    expect(screen.queryByRole("button", { name: /substitution/i })).toBeNull();
  });

  it("hides substitution button when managerMode is false", () => {
    renderWithContext(
      <ManagerModeControls
        {...defaultProps}
        managerMode={false}
        gameStarted={true}
        gameOver={false}
      />,
    );
    expect(screen.queryByRole("button", { name: /substitution/i })).toBeNull();
  });
});
