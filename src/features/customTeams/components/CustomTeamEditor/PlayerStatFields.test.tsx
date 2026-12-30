import * as React from "react";

import {
  DEFAULT_BATTING_STAMINA,
  DEFAULT_PITCHING_STAMINA,
} from "@feat/customTeams/storage/customTeamSanitizers";
import { estimatedFielding } from "@shared/utils/fielding";
import { act, fireEvent, render as renderAlone, renderHook, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import type { EditorPlayer } from "./editorState";
import { initEditorState } from "./editorState";
import PlayerStatFields from "./PlayerStatFields";
import { usePlayerView } from "./usePlayerView";

/** The link to the help needs the app's addresses. */
const render = (page: React.ReactElement) => renderAlone(page, { wrapper: MemoryRouter });

const makeHitter = (contact = 30, power = 30, speed = 30) => ({
  id: "p1",
  name: "Test Hitter",
  role: "batter" as const,
  position: "LF",
  handedness: "R" as const,
  contact,
  power,
  speed,
});

const makePitcher = (velocity = 40, control = 40, movement = 40) => ({
  id: "p2",
  name: "Test Pitcher",
  role: "pitcher" as const,
  position: "SP",
  handedness: "R" as const,
  velocity,
  control,
  movement,
});

const slider = (name: string) => screen.queryByRole("slider", { name });

describe("PlayerStatFields", () => {
  it("links to what each stat does", () => {
    render(<PlayerStatFields player={makeHitter()} onChange={vi.fn()} />);
    const link = screen.getByRole("link", { name: "What each stat does" });
    expect(link).toHaveAttribute("href", "/help/teams/#what-each-stat-does");
  });

  it("renders hitter sliders for contact, power, speed", () => {
    render(<PlayerStatFields player={makeHitter()} onChange={vi.fn()} />);
    expect(slider("Contact")).toBeInTheDocument();
    expect(slider("Power")).toBeInTheDocument();
    expect(slider("Speed")).toBeInTheDocument();
    expect(slider("Velocity")).not.toBeInTheDocument();
  });

  it("renders pitcher sliders for velocity, control, movement", () => {
    render(<PlayerStatFields player={makePitcher()} onChange={vi.fn()} />);
    expect(slider("Velocity")).toBeInTheDocument();
    expect(slider("Control")).toBeInTheDocument();
    expect(slider("Movement")).toBeInTheDocument();
    expect(slider("Contact")).not.toBeInTheDocument();
  });

  it("calls onChange with updated stat key when slider changes", () => {
    const onChange = vi.fn();
    render(<PlayerStatFields player={makeHitter(30, 30, 30)} onChange={onChange} />);
    fireEvent.change(slider("Contact")!, { target: { value: "50" } });
    expect(onChange).toHaveBeenCalledWith({ contact: 50 });
    fireEvent.click(screen.getByRole("button", { name: "Contact up" }));
    expect(onChange).toHaveBeenLastCalledWith({ contact: 31 });
    fireEvent.click(screen.getByRole("button", { name: "Contact down" }));
    expect(onChange).toHaveBeenLastCalledWith({ contact: 29 });
  });

  describe("isExistingPlayer=true (stats locked after creation)", () => {
    it("shows the main ratings as plain numbers, not as sliders", () => {
      render(
        <PlayerStatFields
          player={makeHitter(41, 42, 43)}
          isExistingPlayer={true}
          onChange={vi.fn()}
        />,
      );
      expect(screen.queryByLabelText(/contact|power|speed/i)).not.toBeInTheDocument();
      expect(screen.getByTestId("locked-contact")).toHaveTextContent("Contact41");
      expect(screen.getByTestId("locked-power")).toHaveTextContent("Power42");
      expect(screen.getByTestId("locked-speed")).toHaveTextContent("Speed43");
    });

    it("shows locked hint", () => {
      render(
        <PlayerStatFields
          player={makeHitter(40, 40, 40)}
          isExistingPlayer={true}
          onChange={vi.fn()}
        />,
      );
      expect(screen.getByText(/main ratings are locked/i)).toBeInTheDocument();
    });

    it("does not show over-cap warning even when over cap", () => {
      render(
        <PlayerStatFields
          player={makeHitter(60, 60, 60)}
          isExistingPlayer={true}
          onChange={vi.fn()}
        />,
      );
      expect(screen.queryByText(/can go up to/i)).not.toBeInTheDocument();
    });

    it("stamina slider stays enabled while core stats are locked (two-tier model)", () => {
      const onChange = vi.fn();
      render(
        <PlayerStatFields
          player={makeHitter(40, 40, 40)}
          isExistingPlayer={true}
          onChange={onChange}
        />,
      );
      const staminaSlider = screen.getByLabelText(/^stamina$/i);
      expect(staminaSlider).not.toBeDisabled();
      fireEvent.change(staminaSlider, { target: { value: "70" } });
      expect(onChange).toHaveBeenCalledWith({ stamina: 70 });
    });
  });
});

describe("PlayerStatFields — stamina sliders", () => {
  it("renders Stamina slider for hitters with default value when stamina is absent", () => {
    render(<PlayerStatFields player={makeHitter()} onChange={vi.fn()} />);
    const slider = screen.getByLabelText(/^stamina$/i);
    expect(slider).toBeInTheDocument();
    expect(slider).toHaveValue(String(DEFAULT_BATTING_STAMINA));
  });

  it("renders Stamina slider for pitchers with default value when stamina is absent", () => {
    render(<PlayerStatFields player={makePitcher()} onChange={vi.fn()} />);
    const slider = screen.getByLabelText(/^stamina$/i);
    expect(slider).toBeInTheDocument();
    expect(slider).toHaveValue(String(DEFAULT_PITCHING_STAMINA));
  });

  it("renders exactly one Stamina slider for hitters", () => {
    render(<PlayerStatFields player={makeHitter()} onChange={vi.fn()} />);
    expect(screen.getAllByLabelText(/^stamina$/i)).toHaveLength(1);
  });

  it("renders exactly one Stamina slider for pitchers", () => {
    render(<PlayerStatFields player={makePitcher()} onChange={vi.fn()} />);
    expect(screen.getAllByLabelText(/^stamina$/i)).toHaveLength(1);
  });

  it("reflects explicit stamina value on hitter slider", () => {
    render(<PlayerStatFields player={{ ...makeHitter(), stamina: 80 }} onChange={vi.fn()} />);
    expect(screen.getByLabelText(/^stamina$/i)).toHaveValue("80");
  });

  it("reflects explicit stamina value on pitcher slider", () => {
    render(<PlayerStatFields player={{ ...makePitcher(), stamina: 90 }} onChange={vi.fn()} />);
    expect(screen.getByLabelText(/^stamina$/i)).toHaveValue("90");
  });

  it("calls onChange with stamina patch when hitter stamina slider changes", () => {
    const onChange = vi.fn();
    render(<PlayerStatFields player={makeHitter()} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/^stamina$/i), { target: { value: "75" } });
    expect(onChange).toHaveBeenCalledWith({ stamina: 75 });
  });

  it("calls onChange with stamina patch when pitcher stamina slider changes", () => {
    const onChange = vi.fn();
    render(<PlayerStatFields player={makePitcher()} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/^stamina$/i), { target: { value: "85" } });
    expect(onChange).toHaveBeenCalledWith({ stamina: 85 });
  });

  it("stamina slider is enabled for existing hitter and calls onChange", () => {
    const onChange = vi.fn();
    render(<PlayerStatFields player={makeHitter()} isExistingPlayer={true} onChange={onChange} />);
    const slider = screen.getByLabelText(/^stamina$/i);
    expect(slider).not.toBeDisabled();
    fireEvent.change(slider, { target: { value: "75" } });
    expect(onChange).toHaveBeenCalledWith({ stamina: 75 });
  });

  it("stamina slider is enabled for existing pitcher and calls onChange", () => {
    const onChange = vi.fn();
    render(<PlayerStatFields player={makePitcher()} isExistingPlayer={true} onChange={onChange} />);
    const slider = screen.getByLabelText(/^stamina$/i);
    expect(slider).not.toBeDisabled();
    fireEvent.change(slider, { target: { value: "85" } });
    expect(onChange).toHaveBeenCalledWith({ stamina: 85 });
  });
});

describe("PlayerStatFields — fielding", () => {
  it("shows the estimate until the slider moves, then saves the number", () => {
    const onChange = vi.fn();
    const player = makeHitter();
    render(<PlayerStatFields player={player} onChange={onChange} />);
    const slider = screen.getByRole("slider", { name: /fielding/i }) as HTMLInputElement;
    expect(Number(slider.value)).toBe(estimatedFielding(player.id));
    expect(screen.getByText(/estimated for this player/i)).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: "75" } });
    expect(onChange).toHaveBeenCalledWith({ fielding: 75 });
  });

  it("stays adjustable when core stats are locked, and claims nothing about who set it", () => {
    const onChange = vi.fn();
    render(
      <PlayerStatFields
        player={{ ...makePitcher(), fielding: 80 }}
        onChange={onChange}
        isExistingPlayer
      />,
    );
    expect(screen.getByRole("slider", { name: /fielding/i })).not.toBeDisabled();
    expect(screen.queryByText(/estimated for this player|set by you/i)).not.toBeInTheDocument();
    expect(screen.getByText(/none of a pitcher.s points/i)).toBeInTheDocument();
    expect(screen.queryByText(/shortstop|DH/)).not.toBeInTheDocument();
  });

  it("warns before a good glove is lost, and only when it couldn't be put back", () => {
    const player = { ...makeHitter(50, 50, 50), fielding: 70, givenFielding: 80 };
    const { rerender } = render(<PlayerStatFields player={player} onChange={vi.fn()} />);
    expect(screen.getByText(/started with 80\..*can't go back/i)).toBeInTheDocument();

    rerender(<PlayerStatFields player={{ ...player, fielding: 80 }} onChange={vi.fn()} />);
    expect(screen.queryByText(/can't go back/i)).not.toBeInTheDocument();
    rerender(<PlayerStatFields player={{ ...player, power: 30 }} onChange={vi.fn()} />);
    expect(screen.queryByText(/can't go back/i)).not.toBeInTheDocument();
  });
});

/** The one total, at the top of the page. */
describe("the points of the open player", () => {
  const pointsOf = (player: EditorPlayer, isExistingPlayer = false) => {
    const { result } = renderHook(() =>
      usePlayerView({
        state: initEditorState(),
        player,
        looks: new Map(),
        savedNumbers: new Map(),
        isExistingPlayer,
        isLocked: false,
      }),
    );
    act(() => result.current.openTab("ratings"));
    return [result.current.message, result.current.tooManyPoints];
  };
  const hitter = (bat: number, fielding: number, givenFielding?: number) => ({
    ...makeHitter(bat, bat, bat),
    fielding,
    givenFielding,
  });

  it("counts every two points of a hitter's fielding as one, and none of a pitcher's", () => {
    expect(pointsOf(hitter(30, 100))).toEqual(["140 of 180 points", false]);
    expect(pointsOf(hitter(50, 60))).toEqual(["180 of 180 points", false]);
    expect(pointsOf({ ...makePitcher(), fielding: 100 })).toEqual(["120 of 160 points", false]);
  });

  it("warns about too many", () => {
    expect(pointsOf(hitter(60, 60))).toEqual(["210 of 180 points, 30 too many", true]);
    expect(pointsOf(makePitcher(60, 60, 60))).toEqual(["180 of 160 points, 20 too many", true]);
  });

  it("lets a hitter keep a good glove they came with, and says so", () => {
    expect(pointsOf(hitter(50, 80, 80))).toEqual(["190 points, allowed with this fielding", false]);
  });

  it("shows a saved hitter's, whose glove can still change, but not a saved pitcher's", () => {
    expect(pointsOf(hitter(50, 90, 80), true)).toEqual(["195 of 180 points, 15 too many", true]);
    expect(pointsOf(hitter(70, 60, 60), true)).toEqual(["240 of 180 points", false]);
    expect(pointsOf(makePitcher(60, 60, 60), true)).toEqual(["", false]);
  });
});

it("says how good a glove can be when it is over the limit", () => {
  const player = { ...makeHitter(50, 50, 50), fielding: 90, givenFielding: 80 };
  render(<PlayerStatFields player={player} isExistingPlayer onChange={vi.fn()} />);
  expect(slider("Fielding")).toHaveAccessibleDescription("Fielding can go up to 80.");
});
