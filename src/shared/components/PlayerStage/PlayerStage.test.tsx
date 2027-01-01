import * as React from "react";

import { theme } from "@shared/theme";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PlayerStage from ".";
import PlayerSide from "./PlayerSide";

const person = (id: string, name: string) => ({
  id,
  name,
  detail: "Catcher",
  aside: ["#2"],
  face: null,
});
const groups = [
  { title: "Lineup", people: [person("a", "Ann"), person("b", "Bob")] },
  { title: "Bench", people: [] },
  { title: "Pitchers", people: [person("c", "Cal")] },
];
const everybody = groups.flatMap(({ people }) => people);

const onChoose = vi.fn();
const onAdd = vi.fn();
const Stage: React.FunctionComponent<{ adds?: boolean; addsAtEnd?: boolean }> = ({
  adds,
  addsAtEnd,
}) => {
  const [id, setId] = React.useState("a");
  const at = everybody.findIndex((one) => one.id === id);
  return (
    <ThemeProvider theme={theme}>
      <PlayerStage
        aria-label="Player"
        picture={<p>picture</p>}
        who={{
          id,
          name: everybody[at].name,
          facts: `${at + 1} of 3`,
          groups,
          onChoose: (wanted, by) => {
            onChoose(wanted, by);
            setId(wanted);
          },
          previous: everybody[at - 1],
          next: everybody[at + 1],
          another:
            adds || (addsAtEnd && !everybody[at + 1])
              ? { label: "Add another", onClick: onAdd }
              : undefined,
        }}
      />
    </ThemeProvider>
  );
};
const listeners = new Set<() => void>();
const setScreen = (isDesktop: boolean) =>
  vi.stubGlobal("matchMedia", () => ({
    matches: isDesktop,
    addEventListener: (_: string, changed: () => void) => listeners.add(changed),
    removeEventListener: (_: string, changed: () => void) => listeners.delete(changed),
  }));

beforeEach(() => {
  vi.clearAllMocks();
  setScreen(false);
});

describe("PlayerStage", () => {
  it("goes through the players with arrows that say who comes next, and keeps the focus", () => {
    render(<Stage />);
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    const previous = screen.getByTestId("previous-player");
    fireEvent.click(previous);
    expect(onChoose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Next: Bob" }));
    expect(onChoose).toHaveBeenLastCalledWith("b", "arrow");
    expect(status).toHaveTextContent("Bob: 2 of 3");
    previous.focus();
    fireEvent.click(screen.getByRole("button", { name: "Previous: Ann" }));
    expect(previous).toHaveAttribute("aria-disabled", "true");
    expect(previous).toHaveFocus();
  });

  it("opens everybody in a window at whoever is shown, and changes nothing when it is left", () => {
    render(<Stage />);
    const opener = screen.getByRole("button", { name: /Ann.*1 of 3.*Choose a player/ });
    expect(opener).toHaveAttribute("aria-haspopup", "dialog");
    const open = () => {
      fireEvent.click(opener);
      return screen.getByRole("dialog", { name: "Choose a player" });
    };
    const ann = within(open()).getByRole("button", { name: /Ann/ });
    expect(ann).toHaveAttribute("aria-current", "true");
    expect(ann).toHaveFocus();
    // Nobody is on the bench.
    expect(screen.getAllByRole("heading", { level: 3 }).map((one) => one.textContent)).toEqual([
      "Lineup",
      "Pitchers",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Picking the same one again is only a way to close it.
    fireEvent.click(within(open()).getByRole("button", { name: /Ann/ }));
    expect(onChoose).not.toHaveBeenCalled();
    fireEvent.click(within(open()).getByRole("button", { name: /Cal/ }));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("c", "window");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ignores the second tap of a double tap on the name, but not the keyboard", () => {
    // A slow computer may take longer than a double tap between two lines of this test.
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    render(<Stage />);
    fireEvent.click(screen.getByTestId("choose-player"));
    const cal = within(screen.getByRole("dialog")).getByRole("button", { name: /Cal/ });
    fireEvent.click(cal, { detail: 2 });
    expect(onChoose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(cal, { detail: 0 });
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("c", "window");
    // Later on, a tap is meant.
    fireEvent.click(screen.getByTestId("choose-player"));
    now.mockReturnValue(1500);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Bob/ }), {
      detail: 1,
    });
    expect(onChoose).toHaveBeenLastCalledWith("b", "window");
    now.mockRestore();
  });

  it("keeps the focus near when the last step forward leads to adding somebody", () => {
    render(<Stage addsAtEnd />);
    fireEvent.click(screen.getByTestId("next-player"));
    fireEvent.click(screen.getByTestId("next-player"));
    expect(screen.getByRole("button", { name: "Add another" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous: Bob" })).toHaveFocus();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("doesn't open the window again after a tablet was turned to desktop width and back", () => {
    const { rerender } = render(<Stage />);
    fireEvent.click(screen.getByTestId("choose-player"));
    for (const isDesktop of [true, false]) {
      setScreen(isDesktop);
      act(() => listeners.forEach((changed) => changed()));
      rerender(<Stage />);
      expect(screen.queryByRole("dialog")).toBeNull();
    }
  });

  it("offers to add somebody in words instead of with an arrow", () => {
    render(<Stage adds />);
    expect(screen.queryByTestId("next-player")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add another" }));
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it("only shows the name on a desktop, where the list is beside the picture", () => {
    setScreen(true);
    render(<Stage />);
    expect(screen.getByText("Ann")).toBeInTheDocument();
    expect(screen.queryByTestId("choose-player")).toBeNull();
  });

  it("does nothing when the open player is picked in the list beside the picture", () => {
    render(
      <ThemeProvider theme={theme}>
        <PlayerSide groups={groups} chosen="a" onChoose={onChoose} />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Ann/ }));
    expect(onChoose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Bob/ }));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("b");
  });
});
