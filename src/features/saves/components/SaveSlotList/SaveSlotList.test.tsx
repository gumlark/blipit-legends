import * as React from "react";

import type { State } from "@feat/gameplay/context/index";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@storage/saveIO", () => ({
  formatSaveDate: vi.fn(() => "Jan 1, 2025"),
}));

import { makeSaveDoc } from "@test/helpers/saves";
import { expectPseudoInset, makeState } from "@test/testHelpers";

import SaveSlotList from "./index";

const defaultProps = {
  saves: [makeSaveDoc()],
  teamIds: new Set<string>(),
  onLoad: vi.fn(),
  onDelete: vi.fn(),
};

describe("SaveSlotList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders save slot items", () => {
    render(<SaveSlotList {...defaultProps} />);
    expect(screen.getByText("Test Save")).toBeInTheDocument();
  });

  it("shows the seed of each save", () => {
    const save = { ...makeSaveDoc(), seed: "abc123" };
    render(<SaveSlotList {...defaultProps} saves={[save]} />);
    expect(screen.getByTestId("slot-seed")).toHaveTextContent("Seed: abc123");
  });

  describe("with a game from before saves knew who pitches", () => {
    const { lineupOrder: _l, rosterPitchers: _p, ...state } = makeState({ inning: 6 });
    const old = makeSaveDoc({
      scoreSnapshot: { away: 3, home: 2 },
      stateSnapshot: { state: state as State, rngState: 1 },
    });

    it("says so and where it stood, and can still delete it", () => {
      render(<SaveSlotList {...defaultProps} saves={[old]} />);
      expect(screen.getByTestId("slot-too-old")).toHaveTextContent(
        "Score 3 to 2, inning 6. This game is too old to play on. It stays here until you delete it.",
      );
      expect(screen.queryByTestId("load-save-button")).not.toBeInTheDocument();
      expect(screen.getByTestId("delete-save-button")).toBeInTheDocument();
    });

    it.each([
      ["its teams are still here", new Set(state.teams)],
      ["the teams couldn't be read", null],
    ])("can be loaded when %s", (_, teamIds) => {
      render(<SaveSlotList {...defaultProps} saves={[old]} teamIds={teamIds} />);
      expect(screen.getByTestId("load-save-button")).toBeInTheDocument();
      expect(screen.queryByTestId("slot-too-old")).not.toBeInTheDocument();
    });

    it("still shows it when it was finished", () => {
      const over = { state: { ...state, gameOver: true } as State, rngState: 1 };
      render(<SaveSlotList {...defaultProps} saves={[{ ...old, stateSnapshot: over }]} />);
      expect(screen.getByTestId("load-save-button")).toBeInTheDocument();
      expect(screen.queryByTestId("slot-too-old")).not.toBeInTheDocument();
    });
  });

  it("shows a delete button for each save", () => {
    render(<SaveSlotList {...defaultProps} />);
    expect(screen.getByTestId("delete-save-button")).toBeInTheDocument();
  });

  it("keeps local load and delete actions without a JSON export action", () => {
    render(<SaveSlotList {...defaultProps} />);
    expect(screen.getByTestId("load-save-button")).toBeInTheDocument();
    expect(screen.getByTestId("delete-save-button")).toBeInTheDocument();
    expect(screen.queryByTestId("export-save-button")).not.toBeInTheDocument();
  });

  it("deletes a save only after its question, which names it, is answered", () => {
    const onDelete = vi.fn();
    render(<SaveSlotList {...defaultProps} onDelete={onDelete} />);
    fireEvent.click(screen.getByTestId("delete-save-button"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Test Save");
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledExactlyOnceWith("save_1");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("keeps the save after Cancel", () => {
    const onDelete = vi.fn();
    render(<SaveSlotList {...defaultProps} onDelete={onDelete} />);
    fireEvent.click(screen.getByTestId("delete-save-button"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("uses pseudo-element hit expansion on save action buttons", () => {
    render(<SaveSlotList {...defaultProps} />);
    expectPseudoInset(screen.getByTestId("load-save-button"), 6);
    expectPseudoInset(screen.getByTestId("delete-save-button"), 6);
  });
});
