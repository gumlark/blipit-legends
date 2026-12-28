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

  it("shows the nearest symbol first and keeps the crowded bag and original runner on a tap", () => {
    const { container, rerender } = render(field());
    const bag = container.querySelector('[data-detail="first"]')!;
    const runner = container.querySelector('[data-detail="runner0"] path')!;
    const place = (element: Element, x: number) =>
      vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(x - 3, 97, 6, 6));
    place(bag, 107);
    place(runner, 101);
    point(bag, "pointerdown");
    rerender(field(game({ baseLayout: [0, 0, 0], baseRunnerIds: [null, null, null] })));
    point(bag, "pointerup");
    const spot = screen.getByRole("dialog", { name: "At this spot" });
    expect(spot.querySelector("p")?.textContent).toBe("Jo Hill · Runner from first · Lake City");
    expect(spot.textContent).toContain("First base");
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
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
