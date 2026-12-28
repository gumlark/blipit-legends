import type { ContextValue } from "@feat/gameplay/context/index";
import { GameContext } from "@feat/gameplay/context/index";
import type { PlayLine } from "@feat/gameplay/context/playLines";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeContextValue } from "@test/testHelpers";

import PlayAnnouncer from ".";

const gate = vi.hoisted(() => ({ ready: true }));
vi.mock("@feat/gameplay/context/presentation", () => ({ usePresentationGate: () => gate }));
beforeEach(() => {
  gate.ready = true;
});

const line = (text: string, runs = 0): PlayLine => ({ inning: 1, half: 0, tag: "", text, runs });
const at = (overrides: Partial<ContextValue>) => (
  <GameContext.Provider
    value={makeContextValue({ gameInstanceId: "g1", teamLabels: ["Away", "Home"], ...overrides })}
  >
    <PlayAnnouncer />
  </GameContext.Provider>
);
const spoken = () => screen.getByRole("status");

describe("PlayAnnouncer", () => {
  it("reads out a new play, with the score when a run came in", () => {
    const { rerender } = render(at({ plays: [] }));
    expect(spoken()).toBeEmptyDOMElement();
    rerender(at({ plays: [line("Al Ortiz walks")] }));
    expect(spoken()).toHaveTextContent(/^Al Ortiz walks\.$/);
    rerender(at({ plays: [line("Al Ortiz walks"), line("Bo Reed doubles", 1)], score: [1, 0] }));
    expect(spoken()).toHaveTextContent(/^Bo Reed doubles\. Away 1, Home 0\.$/);
  });

  it("keeps the previous score intact until reveal, without repeating it on pause or re-entry", () => {
    const { rerender, unmount } = render(at({ plays: [] }));
    const first = line("Al Ortiz scores", 1);
    const next = { plays: [first, line("Bo Reed scores", 1)], score: [2, 0] as [number, number] };
    rerender(at({ plays: [first], score: [1, 0] }));
    const previous = spoken().firstChild;
    gate.ready = false;
    rerender(at(next));
    expect(spoken().firstChild).toBe(previous);
    expect(spoken()).toHaveTextContent(/^Al Ortiz scores\. Away 1, Home 0\.$/);
    gate.ready = true;
    rerender(at(next));
    expect(spoken()).toHaveTextContent(/^Bo Reed scores\. Away 2, Home 0\.$/);
    const published = spoken().firstChild;
    rerender(at(next));
    expect(spoken().firstChild).toBe(published);
    unmount();
    render(at(next));
    expect(spoken()).toBeEmptyDOMElement();
  });

  it("reads everything that came in together, such as a new pitcher and the next out", () => {
    const { rerender } = render(at({ plays: [] }));
    rerender(at({ plays: [line("Cy Lane comes in"), line("Al Ortiz strikes out")] }));
    expect(spoken()).toHaveTextContent(/^Cy Lane comes in\. Al Ortiz strikes out\.$/);
  });

  it("reads the same words again when they happen again", () => {
    const { rerender } = render(at({ plays: [] }));
    rerender(at({ plays: [line("Al Ortiz walks")] }));
    const first = spoken().firstChild;
    rerender(at({ plays: [line("Al Ortiz walks"), line("Al Ortiz walks")] }));
    expect(spoken().firstChild).not.toBe(first);
  });

  it("keeps quiet about what happened before the page or another game was opened", () => {
    const { rerender } = render(at({ plays: [line("Al Ortiz walks")] }));
    expect(spoken()).toBeEmptyDOMElement();
    rerender(at({ gameInstanceId: "g2", plays: [line("Bo Reed walks"), line("Cy Lane walks")] }));
    expect(spoken()).toBeEmptyDOMElement();
    const older = Array.from({ length: 40 }, () => line("Di Moss walks"));
    rerender(at({ gameInstanceId: "g2", plays: older }));
    expect(spoken()).toBeEmptyDOMElement();
  });
});
