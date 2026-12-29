import * as React from "react";

import { type ContextValue, GameContext } from "@feat/gameplay/context/index";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { makeContextValue } from "@test/testHelpers";

import Diamond from ".";

const game = (changes: Partial<ContextValue> = {}) =>
  makeContextValue({
    teamLabels: ["Lake City", "East Bay"],
    lineupOrder: [["bat"], ["catch", "unknown"]],
    lineupPositions: [[], ["C"]],
    baseLayout: [1, 1, 1],
    baseRunnerIds: ["run", "missing", null],
    playerOverrides: [
      { bat: { nickname: "Terry Burns" }, run: { nickname: "Jo Hill" } },
      { catch: { nickname: "Sam Jones" }, unknown: { nickname: "Unassigned player" } },
    ],
    ...changes,
  });
const field = (ctx = game()) => (
  <GameContext.Provider value={ctx}>
    <Diamond />
  </GameContext.Provider>
);

const overlay = (onKeyDown = vi.fn(), withScore = false) => (
  <div data-testid="broadcast-overlay" onKeyDown={onKeyDown}>
    {withScore && (
      <div data-testid="broadcast-scorebug">
        <button type="button" aria-expanded="true">
          Bases
        </button>
      </div>
    )}
    <div>{field()}</div>
    <button type="button">Pause</button>
  </div>
);

// jsdom versions without PointerEvent still pass these fields through React.
const point = (node: Element, type: string, x = 100, pointerId = 1, pointerType = "touch") =>
  fireEvent(
    node,
    Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: 100 }), {
      pointerType,
      pointerId,
      isPrimary: pointerId === 1,
    }),
  );

describe("Classic field guide", () => {
  it("keeps the guide and ring in the shared field slot and returns focus before the next Escape", async () => {
    const user = userEvent.setup();
    const shortcut = vi.fn();
    const { container } = render(overlay(shortcut));
    const key = screen.getByRole("button", { name: "Field key" });
    const slot = screen.getByTestId("field-view");
    expect(slot).toHaveAttribute("data-embedded", "true");
    expect(screen.queryByTestId("broadcast-scorebug")).toBeNull();
    expect(screen.queryByTestId("broadcast-view-actions")).toBeNull();
    await user.click(key);
    const chooser = screen.getByRole("combobox", { name: "Find on field" });
    await user.selectOptions(chooser, "player:0:run");
    await user.click(screen.getByRole("button", { name: "Show on field" }));
    const card = screen.getByRole("dialog", { name: "Jo Hill · On first" });
    expect(card.parentElement).toBe(slot);
    expect(card).not.toHaveAttribute("popover");
    expect(card).toHaveAttribute("data-selection", "true");
    expect(card.textContent).toContain("Lake City");
    expect(container.querySelector('[data-selected="player:0:run"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    shortcut.mockClear();
    await user.keyboard("k{Escape}");
    expect(shortcut).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(key).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(shortcut).toHaveBeenCalledOnce();
  });

  it("keeps the halo on the runner when checking the score, then clears it on Close", async () => {
    const user = userEvent.setup();
    const { container } = render(overlay(vi.fn(), true));
    const runner = container.querySelector('[data-detail="runner0"] path')!;
    point(runner, "pointerdown");
    point(runner, "pointerup");
    const halo = container.querySelector('[data-selected="player:0:run"]');
    expect(halo).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Bases" }));
    await user.keyboard("{Escape}");
    expect(container.querySelector("[data-selected]")).toBe(halo);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(container.querySelector("[data-selected]")).toBeNull();
    expect(screen.getByRole("button", { name: "Field key" })).toHaveFocus();
  });

  it("lets touch inspect the player and Tab leave for the shared controls without stealing focus", async () => {
    const user = userEvent.setup();
    const { container } = render(overlay());
    const runner = container.querySelector('[data-detail="runner0"] path')!;
    point(runner, "pointerdown");
    point(runner, "pointerup");
    const card = screen.getByRole("dialog", { name: "Jo Hill · On first" });
    expect(within(card).getByRole("button", { name: "Close" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Pause" })).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(container.querySelector("[data-selected]")).toBeNull();
  });

  it("keeps mouse previews opposite the pointer and lets a click pin the player", async () => {
    const { container } = render(overlay());
    const catcher = container.querySelector('[data-marker="C"] circle')!;
    const slot = screen.getByTestId("field-view");
    vi.spyOn(slot, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 140));
    point(catcher, "pointermove", 100, 1, "mouse");
    expect(screen.getByText("Sam Jones · Catcher · East Bay")).toHaveAttribute(
      "data-above",
      "true",
    );
    point(catcher, "pointerdown", 100, 1, "mouse");
    point(catcher, "pointerup", 100, 1, "mouse");
    expect(screen.getByRole("dialog", { name: "Sam Jones · Catcher" })).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Field key" })).toHaveFocus();
  });

  it("offers one keyboard entry, reads known assignments and returns focus on Escape and Close", async () => {
    const user = userEvent.setup();
    render(field());
    const key = screen.getByRole("button", { name: "Field key" });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("img").querySelector("[tabindex]")).toBeNull();
    await user.tab();
    expect(document.activeElement).toBe(key);
    await user.keyboard("{Enter}");
    const panel = screen.getByRole("dialog", { name: "Field key" });
    expect(document.activeElement).toBe(within(panel).getByRole("button", { name: "Close" }));
    expect(key.getAttribute("aria-expanded")).toBe("true");
    expect(panel.textContent).toContain("Sam Jones · Catcher · East Bay");
    expect(panel.textContent).toContain("Terry Burns · Batter · Lake City");
    expect(panel.textContent).toContain("Jo Hill · Runner from first · Lake City");
    expect(panel.textContent).not.toMatch(/Unassigned player|missing/);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(key);
    await user.keyboard(" ");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(document.activeElement).toBe(key);
  });

  it("identifies the nearest player on a crowded bag and never transfers the ring to another runner", () => {
    const { container, rerender } = render(field());
    const bag = container.querySelector('[data-detail="first"]')!;
    const runner = container.querySelector('[data-detail="runner0"] path')!;
    const place = (element: Element, x: number) =>
      vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(x - 3, 97, 6, 6));
    place(bag, 107);
    place(runner, 101);
    point(bag, "pointerdown");
    point(bag, "pointerup");
    const spot = screen.getByRole("dialog", { name: "Jo Hill · On first" });
    expect(spot.querySelector("p")?.textContent).toBe("Lake City");
    expect(
      container.querySelector('[data-player-id="run"] [data-selected]')?.querySelectorAll("circle"),
    ).toHaveLength(2);
    expect(spot.textContent).not.toContain("Nearby: First base");
    rerender(field(game({ baseRunnerIds: ["other", null, null] })));
    expect(container.querySelector("[data-selected]")).toBeNull();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers the same ring to a keyboard user through one field key", async () => {
    const user = userEvent.setup();
    const { container } = render(field());
    const key = screen.getByRole("button", { name: "Field key" });
    key.focus();
    await user.keyboard("{Enter}");
    const choices = screen.getByRole("combobox", { name: "Find on field" });
    expect(screen.getByRole("button", { name: "Show on field" })).toBeDisabled();
    await user.selectOptions(choices, "second");
    expect(choices).toHaveFocus();
    await user.selectOptions(choices, "player:0:run");
    expect(choices).toHaveFocus();
    expect(container.querySelector("[data-selected]")).toBeNull();
    await user.tab();
    expect(screen.getByRole("button", { name: "Show on field" })).toHaveFocus();
    await user.keyboard(" ");
    expect(screen.getByRole("dialog", { name: "Jo Hill · On first" })).toBeTruthy();
    expect(container.querySelector("[data-selected]")?.getAttribute("data-selected")).toBe(
      "player:0:run",
    );
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(key);
  });

  it("centres the ring on the selected second-base runner, then on the empty bag", () => {
    const { container, rerender } = render(
      field(game({ baseLayout: [0, 1, 0], baseRunnerIds: [null, "run", null] })),
    );
    const marker = container.querySelector('[data-detail="runner1"]')!;
    point(marker, "pointerdown");
    point(marker, "pointerup");
    expect(screen.getByRole("dialog", { name: "Jo Hill · On second" })).toBeTruthy();
    const ring = marker.querySelector("[data-selected] circle")!;
    expect(ring.getAttribute("cx")).toBe(marker.getAttribute("data-x"));
    expect(ring.getAttribute("cy")).toBe(marker.getAttribute("data-z"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.querySelector("[data-selected]")).toBeNull();
    rerender(field(game({ baseLayout: [0, 0, 0], baseRunnerIds: [null, null, null] })));
    const bag = container.querySelector('[data-base="2"]')!;
    point(bag, "pointerdown");
    point(bag, "pointerup");
    expect(screen.getByRole("dialog", { name: "Second base" })).toBeTruthy();
    expect(container.querySelector('[data-selected="second"]')).toBeTruthy();
  });

  it("leaves canceled touches, scrolling and two-finger zoom alone", () => {
    const { container } = render(field());
    const bag = container.querySelector('[data-detail="home"]')!;
    for (const interrupt of [
      () => point(bag, "pointercancel"),
      () => point(bag, "pointermove", 120),
      () => point(document.body, "pointerdown", 120, 2),
      () => fireEvent.scroll(window),
    ]) {
      point(bag, "pointerdown");
      interrupt();
      point(bag, "pointerup");
      expect(screen.queryByRole("dialog")).toBeNull();
    }
  });

  it("dismisses a mouse preview with Escape and gets out of the way of a new decision", () => {
    const { container, rerender } = render(field());
    const marker = container.querySelector('[data-marker="C"] circle')!;
    point(marker, "pointerover", 100, 1, "mouse");
    expect(screen.queryByText("Sam Jones · Catcher · East Bay")).toBeNull();
    point(marker, "pointermove", 100, 1, "mouse");
    expect(screen.getByText("Sam Jones · Catcher · East Bay")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Sam Jones · Catcher · East Bay")).toBeNull();
    const key = screen.getByRole("button", { name: "Field key" });
    fireEvent.click(key);
    rerender(field(game({ pendingDecision: { kind: "bunt" } })));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(key.hasAttribute("disabled")).toBe(true);
  });
});
