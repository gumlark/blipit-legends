import * as React from "react";

import { BASES, FIELDER_SPOTS, RUBBER } from "@blipit/scene3d/field/geometry";
import { WALL, WARNING_TRACK_WIDTH } from "@blipit/scene3d/renderer/ballpark/layout";
import type { ContextValue } from "@feat/gameplay/context/index";
import { GameContext } from "@feat/gameplay/context/index";
import { theme } from "@shared/theme";
import { render } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";

import { makeContextValue } from "@test/testHelpers";

import Diamond from ".";
import { bags, markerSpot, playersAt } from "./markers";
import { parkLayout } from "./parkLayout";

const renderWithContext = (ui: React.ReactElement, ctx: ContextValue = makeContextValue()) =>
  render(<GameContext.Provider value={ctx}>{ui}</GameContext.Provider>);

describe("Diamond", () => {
  it("renders without crashing", () => {
    const { container } = renderWithContext(<Diamond />);
    expect(container.firstChild).not.toBeNull();
  });

  it("renders with runners on all bases", () => {
    const { container } = renderWithContext(
      <Diamond />,
      makeContextValue({ baseLayout: [1, 1, 1] }),
    );
    expect(container.querySelectorAll('[data-marker="runner"]')).toHaveLength(3);
    expect(container.querySelectorAll('[data-marker="batter"]')).toHaveLength(1);
    expect(container.querySelectorAll("[data-marker]")).toHaveLength(13);
    expect(container.querySelector('[role="img"]')?.getAttribute("aria-label")).toContain(
      "Runner on first, Runner on second, Runner on third",
    );
  });

  it("keeps all bags white and outlined, with the triangle alone marking a runner", () => {
    const { container } = render(
      <ThemeProvider theme={theme}>
        <GameContext.Provider value={makeContextValue({ baseLayout: [1, 0, 0] })}>
          <Diamond />
        </GameContext.Provider>
      </ThemeProvider>,
    );
    const fills = [...container.querySelectorAll("[data-base]")].map((base) =>
      base.getAttribute("fill"),
    );
    expect(fills).toEqual(Array(3).fill(theme.colors.baseAway));
    expect(container.querySelector("[data-base]")?.parentElement?.getAttribute("stroke")).toBe(
      theme.colors.bgInputSm,
    );
    expect(container.querySelectorAll('[data-marker="runner"] path')).toHaveLength(1);
    expect(container.querySelector('[role="img"]')?.getAttribute("aria-label")).toContain(
      "Runner on first",
    );
  });

  it("renders with no runners on bases", () => {
    const { container } = renderWithContext(
      <Diamond />,
      makeContextValue({ baseLayout: [0, 0, 0] }),
    );
    expect(container.firstChild).not.toBeNull();
  });

  it("uses the same 3D wall, rubber and bag centres without loading a WebGL scene", () => {
    const park = parkLayout();
    expect(park.wall).toEqual(WALL.map(({ x, z }) => [x, z]));
    expect(park.warningTrackWidth).toBe(WARNING_TRACK_WIDTH);
    expect(park.leftPole[0]).toBeLessThan(0);
    expect(park.rightPole[0]).toBeGreaterThan(0);
    expect(Math.hypot(...park.leftPole)).toBeCloseTo(330 * 0.3048);
    expect(Math.min(...park.wall.map(([, z]) => z))).toBeCloseTo(-400 * 0.3048);
    expect(bags[0][0]).toBeCloseTo(BASES[0][0] - Math.SQRT2 * 0.2286);
    expect(bags[1]).toEqual(BASES[1]);
    expect(bags[2][0]).toBeCloseTo(-bags[0][0]);
    const { container } = renderWithContext(
      <Diamond />,
      makeContextValue({ fielderSpots: { RF: [36, -80] } }),
    );
    const position = (role: string) => {
      const marker = container.querySelector(`[data-marker="${role}"] circle`)!;
      return ["cx", "cy"].map((attr) => Number(marker.getAttribute(attr)));
    };
    expect(position("P")).toEqual(RUBBER);
    expect(position("RF")).toEqual([36, -80]);
    expect(position("LF")).toEqual(FIELDER_SPOTS.LF);
    expect(container.querySelector("canvas")).toBeNull();
    expect(container.querySelector("svg")?.getAttribute("focusable")).toBe("false");
  });

  it("keeps home and first readable while players converge without jumping into slots", () => {
    const runner = markerSpot([0, 0], "runner", -1);
    expect(runner).not.toEqual(markerSpot([0, 0], "C", 1));
    expect(runner).not.toEqual(markerSpot([0, 0], "batter", 1));
    expect(markerSpot(bags[0], "P", 1)).not.toEqual(markerSpot(bags[0], "1B", 1));
    const at = (distance: number) => markerSpot([distance, 0], "runner", -1)[0];
    expect(Math.abs(at(10.01) - at(9.99))).toBeLessThan(0.05);
    expect(at(6)).not.toBe(at(5));
  });

  it("centres the triangle on a bag before the pitch, then shows the true lead and return", () => {
    const { container } = renderWithContext(
      <Diamond />,
      makeContextValue({ baseLayout: [1, 1, 1] }),
    );
    for (const [i, [x, z]] of bags.entries()) {
      const bag = container.querySelector(`[data-base="${i + 1}"]`)!;
      const marker = container.querySelector(`[data-detail="runner${i}"]`)!;
      expect(marker.querySelector("line")).toBeNull();
      expect(marker.getAttribute("data-x")).toBe(String(x));
      expect(marker.getAttribute("data-z")).toBe(String(z));
      expect(bag.compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // Seed 37, pitch 15. A3 has a lead off first as A4 hits a double.
    expect(markerSpot([15.72, -23.07], "runner", 1)).toEqual([15.72, -23.07]);
    for (const [bx, bz] of [[0, 0], ...bags]) {
      for (const side of [-1, 1]) {
        for (let step = 0; step <= 10; step++) {
          const d = step * Math.SQRT1_2;
          const incoming = bx
            ? ([bx - Math.sign(bx) * d, bz + side * d] as const)
            : ([side * d, bz + (bz === 0 ? -d : d)] as const);
          expect(markerSpot(incoming, "runner", side)).toEqual(incoming);
        }
      }
    }
  });

  it("keeps player positions on the recorded tick, including a mid-play resume", () => {
    const track = {
      who: ["p", "runner"],
      from: 25,
      every: 4,
      rows: [
        [0, -1600, 1800, -2000, 500, 1330, -5400],
        [50, -1650, 1710, -2090, 700, 1110, -5800],
      ],
    };
    expect(playersAt(track, null)).toBeUndefined();
    expect(playersAt(track, 24)).toBeUndefined();
    expect(playersAt(track, 27)).toEqual([
      { id: "p", at: [0.25, -16.25] },
      { id: "runner", at: [17.55, -20.45] },
    ]);
    expect(playersAt(track, 30)).toEqual(playersAt(track, 29));
    expect(playersAt({ ...track, rows: [] }, 29)).toBeUndefined();
  });
});
