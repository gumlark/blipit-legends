import * as React from "react";

import { GameContext, type State } from "@feat/gameplay/context/index";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { makeContextValue } from "@test/testHelpers";

import type { Projected } from "../Ball/project";
import { fieldKey } from "./fieldKey";
import { bags } from "./markers";
import { Players } from "./Players";

let actors: Projected[] | undefined;
let before: State;
vi.mock("@feat/gameplay/components/Ball/useClassicPlay", () => ({
  useClassicPlay: () => ({ actors, event: { kind: "pitch", before }, tick: null }),
}));

const view = () => (
  <GameContext.Provider value={makeContextValue({ teamLabels: ["Later visitors", "Later hosts"] })}>
    <svg>
      <Players />
    </svg>
  </GameContext.Provider>
);

describe("Projected field markers", () => {
  it("shows only the players on stage, using both teams' identities through a side change", () => {
    before = makeContextValue({
      teamLabels: ["Visitors", "Hosts"],
      lineupOrder: [["shared"], ["shared"]],
      lineupPositions: [["SS"], ["C"]],
      playerOverrides: [{ shared: { nickname: "J. Valle" } }, { shared: { nickname: "D. Marsh" } }],
    });
    const departing: Projected = {
      role: "exit_0",
      team: 1,
      playerId: "shared",
      at: [8, 2],
      offense: false,
    };
    const arriving: Projected = {
      role: "SS",
      team: 0,
      playerId: "shared",
      at: [-14, -18],
      offense: false,
    };
    actors = [departing, arriving, arriving];
    const { container, rerender } = render(view());
    const markers = () => [...container.querySelectorAll("[data-marker]")];
    const key = fieldKey(before);
    expect(markers().map((m) => key.describe(m.getAttribute("data-detail")!))).toEqual([
      "D. Marsh · Catcher · Hosts",
      "J. Valle · Shortstop · Visitors",
    ]);
    const next = markers()[1];
    actors = [{ ...arriving, at: [-12, -19] }];
    rerender(view());
    expect(markers()[0]).toBe(next);
    expect(next.getAttribute("data-team")).toBe("0");
    expect(next.getAttribute("data-player-id")).toBe("shared");
    expect(next.getAttribute("data-x")).toBe("-12");
    expect(next.getAttribute("data-z")).toBe("-19");
    actors = [];
    rerender(view());
    expect(markers()).toHaveLength(0);
    expect(container.querySelectorAll("[data-base]")).toHaveLength(3);
    actors = undefined;
    rerender(view());
    expect(markers()).toHaveLength(10);
  });

  it("follows a single runner from the bag to the lead and back without a glyph offset", () => {
    before = makeContextValue({ baseLayout: [1, 0, 0], baseRunnerIds: ["r", null, null] });
    const runner: Projected = {
      role: "runner_1",
      playerId: "r",
      team: 0,
      offense: true,
      at: bags[0],
    };
    actors = [runner];
    const { container, rerender } = render(view());
    const marker = container.querySelector('[data-marker="runner"]')!;
    for (const at of [bags[0], [15.72, -23.07] as const, bags[0]]) {
      actors = [{ ...runner, at }];
      rerender(view());
      expect(container.querySelector("[data-marker]")).toBe(marker);
      expect(marker.querySelector("line")).toBeNull();
      expect(marker.querySelector("path")?.getAttribute("d")).toMatch(`M${at[0]} ${at[1] - 3.8} `);
    }
  });
});
