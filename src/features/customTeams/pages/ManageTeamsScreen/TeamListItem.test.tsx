import * as React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@feat/customTeams/adapters/customTeamAdapter", () => ({
  customTeamToDisplayName: vi.fn((team: { name: string }) => team.name),
}));

import type { TeamWithRoster } from "@storage/types";

import TeamListItem from "./TeamListItem";

const makeTeam = (overrides: Partial<TeamWithRoster> = {}): TeamWithRoster =>
  ({
    id: "ct_test1",
    name: "Test Team",
    city: "Testville",
    abbreviation: "TST",
    roster: {
      lineup: Array(8).fill({
        id: "p1",
        name: "Player",
        position: "SS",
        contactMod: 0,
        powerMod: 0,
      }),
      pitchers: [{ id: "p9", name: "Pitcher", role: "SP" as const, contactMod: 0, powerMod: 0 }],
      bench: [{ id: "p10", name: "Bench", position: "OF", contactMod: 0, powerMod: 0 }],
    },
    ...overrides,
  }) as unknown as TeamWithRoster;

describe("TeamListItem", () => {
  it("renders the team name", () => {
    render(
      <TeamListItem
        team={makeTeam()}
        onCareerStats={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onHide={vi.fn()}
        onFill={vi.fn()}
      />,
    );
    expect(screen.getByText("Test Team")).toBeInTheDocument();
  });

  it("renders player count metadata", () => {
    render(
      <TeamListItem
        team={makeTeam()}
        onCareerStats={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onHide={vi.fn()}
        onFill={vi.fn()}
      />,
    );
    expect(screen.getByText(/8 batters/i)).toBeInTheDocument();
    expect(screen.getByText(/1 pitchers/i)).toBeInTheDocument();
    expect(screen.getByText(/1 bench/i)).toBeInTheDocument();
  });

  it("calls onEdit with team id when Edit is clicked", () => {
    const onEdit = vi.fn();
    render(
      <TeamListItem
        team={makeTeam()}
        onCareerStats={vi.fn()}
        onEdit={onEdit}
        onDelete={vi.fn()}
        onHide={vi.fn()}
        onFill={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("custom-team-edit-button"));
    expect(onEdit).toHaveBeenCalledWith("ct_test1");
  });

  it("calls onDelete once the question about deleting is answered", () => {
    const onDelete = vi.fn();
    render(
      <TeamListItem
        team={makeTeam()}
        onCareerStats={vi.fn()}
        onEdit={vi.fn()}
        onDelete={onDelete}
        onHide={vi.fn()}
        isLocked={false}
        hasPlayed={false}
        onFill={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("custom-team-delete-button"));
    expect(screen.getByRole("alertdialog", { name: "Delete Test Team?" })).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("confirm-window-go-ahead"));
    expect(onDelete).toHaveBeenCalledWith("ct_test1");
  });

  it("does NOT call onDelete after the way out of the question", () => {
    const onDelete = vi.fn();
    render(
      <TeamListItem
        team={makeTeam()}
        onCareerStats={vi.fn()}
        onEdit={vi.fn()}
        onDelete={onDelete}
        onHide={vi.fn()}
        isLocked={false}
        hasPlayed={false}
        onFill={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("custom-team-delete-button"));
    fireEvent.click(screen.getByTestId("confirm-window-way-out"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();
  });

  const renderCard = (props: Partial<React.ComponentProps<typeof TeamListItem>>) => {
    const handlers = { onCareerStats: vi.fn(), onEdit: vi.fn(), onFill: vi.fn() };
    const [onDelete, onHide] = [vi.fn(), vi.fn()];
    render(<TeamListItem team={makeTeam()} {...handlers} {...{ onDelete, onHide }} {...props} />);
    return { onDelete, onHide };
  };
  const hideButton = () => screen.queryByRole("button", { name: "Hide Test Team" });
  const deleteButton = () => screen.queryByRole("button", { name: "Delete Test Team" });

  it("offers to hide a team that has played, and says first why it can't be deleted", () => {
    const { onDelete, onHide } = renderCard({ isLocked: false, hasPlayed: true });
    expect(deleteButton()).toBeNull();
    fireEvent.click(hideButton()!);
    const question = screen.getByRole("alertdialog", { name: "Hide Test Team?" });
    expect(question).toHaveTextContent("has played, so it can’t be deleted");
    fireEvent.click(screen.getByTestId("confirm-window-way-out"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onHide).not.toHaveBeenCalled();

    fireEvent.click(hideButton()!);
    fireEvent.click(screen.getByTestId("confirm-window-go-ahead"));
    expect(onHide).toHaveBeenCalledWith("ct_test1");
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("waits with Delete until it is known whether the team has played", () => {
    renderCard({ isLocked: false, hasPlayed: undefined });
    expect(deleteButton()).toBeDisabled();
    expect(hideButton()).toBeNull();
  });

  it.each([true, false])("offers neither during a season, played before: %s", (hasPlayed) => {
    renderCard({ isLocked: true, hasPlayed });
    expect(deleteButton()).toBeNull();
    expect(hideButton()).toBeNull();
  });
});
