import * as React from "react";

import { theme } from "@shared/theme";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PlayerStage from ".";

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
const Stage: React.FunctionComponent<{ adds?: boolean }> = ({ adds }) => {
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
          another: adds ? { label: "Add another", onClick: onAdd } : undefined,
        }}
      />
    </ThemeProvider>
  );
};
const setScreen = (isDesktop: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches: isDesktop }));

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
});
