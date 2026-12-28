import * as React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import LiveManager, { type LiveManagerProps } from "./index";
import { HOLD_SHORTCUT, MANAGER_SHORTCUT, useManagerKeys } from "./useManagerKeys";

const command = { altKey: true, shiftKey: true };

function Controls({ open }: { open: (() => void) | null }) {
  const scope = React.useRef<HTMLDivElement>(null);
  useManagerKeys({ scope, onOpen: open });
  return (
    <>
      <div data-testid="controls" ref={scope}>
        <button type="button" aria-keyshortcuts={MANAGER_SHORTCUT}>
          Manager
        </button>
        <input aria-label="Speed" />
        <select aria-label="Team" />
        <div role="textbox" contentEditable />
      </div>
      <a href="#other">Elsewhere</a>
    </>
  );
}

function manager(overrides: Partial<LiveManagerProps> = {}) {
  const onHoldChange = vi.fn();
  const props: LiveManagerProps = {
    role: "field",
    team: "Georgia",
    score: "GEG 2 · TAV 2",
    inning: "Bottom 9",
    count: "One out · 3–0",
    bases: "Bases loaded",
    headline: "Park batting",
    held: false,
    onHoldChange,
    onConfirmChange: vi.fn(),
    onClose: vi.fn(),
    lineup: null,
    settings: <input aria-label="Threshold" />,
    calls: [
      {
        id: "walk",
        label: "Walk Park",
        onChoose: vi.fn(),
        confirm: { title: "Walk Park?", detail: "This scores a run.", action: "Walk Park" },
      },
    ],
    ...overrides,
  };
  const { rerender } = render(<LiveManager {...props} />);
  const update = (changes: Partial<LiveManagerProps>) =>
    rerender(<LiveManager {...props} {...changes} />);
  return { onHoldChange, update };
}

const hold = () => fireEvent.keyDown(document.activeElement!, { ...command, key: "H" });

describe("Manager keyboard commands", () => {
  // Happy DOM aliases AltGraph to Alt and has no layout or hit testing.
  // Simulate a visible, uncovered game with a physical Alt key.
  beforeEach(() => {
    const get = KeyboardEvent.prototype.getModifierState;
    vi.spyOn(KeyboardEvent.prototype, "getModifierState").mockImplementation(function (
      this: KeyboardEvent,
      key,
    ) {
      return key === "AltGraph" ? false : get.call(this, key);
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 0, 320, 180),
    );
    vi.spyOn(document, "elementFromPoint").mockImplementation(() => document.activeElement);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it("reserves opening for the active game with the exact shortcut", () => {
    const open = vi.fn();
    const { rerender, unmount } = render(<Controls open={open} />);
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+M");
    button.focus();
    const press = () => fireEvent.keyDown(button, { ...command, key: "M" });
    expect(press()).toBe(false);
    expect(open).toHaveBeenCalledOnce();
    rerender(<Controls open={null} />);
    expect(press()).toBe(true);
    unmount();
    fireEvent.keyDown(document.body, { ...command, key: "m" });
    expect(open).toHaveBeenCalledOnce();
  });

  it("leaves typing, assistive technology, repeated and consumed keys alone", () => {
    const open = vi.fn();
    render(<Controls open={open} />);
    const button = screen.getByRole("button");
    button.focus();
    for (const variant of [
      { altKey: false },
      { shiftKey: false },
      { ctrlKey: true },
      { metaKey: true },
      { repeat: true },
      { isComposing: true },
      { key: "h" },
    ]) {
      expect(fireEvent.keyDown(button, { key: "M", ...command, ...variant })).toBe(true);
    }
    button.addEventListener("keydown", (event) => event.preventDefault(), { once: true });
    fireEvent.keyDown(button, { key: "m", ...command });
    for (const target of [
      ...screen.getAllByRole("textbox"),
      screen.getByRole("combobox"),
      screen.getByRole("link"),
    ]) {
      target.focus();
      expect(fireEvent.keyDown(target, { key: "m", ...command })).toBe(true);
    }
    expect(open).not.toHaveBeenCalled();
  });

  it("skips hidden, covered and foreign fullscreen views", () => {
    const open = vi.fn();
    render(<Controls open={open} />);
    const scope = screen.getByTestId("controls");
    const press = () => fireEvent.keyDown(document.body, { ...command, key: "m" });
    scope.hidden = true;
    press();
    scope.hidden = false;
    const elsewhere = screen.getByRole("link");
    elsewhere.setAttribute("aria-modal", "true");
    press();
    elsewhere.removeAttribute("aria-modal");
    const fullscreen = Object.getOwnPropertyDescriptor(document, "fullscreenElement");
    const elementFromPoint = document.elementFromPoint;
    try {
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        value: elsewhere,
      });
      press();
      Object.defineProperty(document, "fullscreenElement", { configurable: true, value: scope });
      scope.getBoundingClientRect = () => new DOMRect(0, 0, 320, 180);
      document.elementFromPoint = () => elsewhere;
      press();
      expect(open).not.toHaveBeenCalled();
      document.elementFromPoint = () => scope;
      press();
      expect(open).toHaveBeenCalledOnce();
    } finally {
      if (fullscreen) Object.defineProperty(document, "fullscreenElement", fullscreen);
      else Reflect.deleteProperty(document, "fullscreenElement");
      document.elementFromPoint = elementFromPoint;
    }
  });

  it("holds the next pitch in live play and resumes without moving keyboard focus", () => {
    const { update, onHoldChange } = manager({ waiting: "The ball is in play." });
    const heading = document.activeElement;
    expect(screen.getByRole("button", { name: "Hold" })).toHaveAttribute(
      "aria-keyshortcuts",
      HOLD_SHORTCUT,
    );
    hold();
    expect(onHoldChange).toHaveBeenCalledWith(true);
    update({ held: true });
    hold();
    expect(onHoldChange).toHaveBeenLastCalledWith(false);
    expect(document.activeElement).toBe(heading);
    update({ backToQuestion: "5 seconds" });
    hold();
    update({ role: "watch" });
    hold();
    update({ shortcuts: false });
    expect(screen.getByRole("button", { name: "Hold" })).not.toHaveAttribute("aria-keyshortcuts");
    hold();
    expect(onHoldChange).toHaveBeenCalledTimes(2);
  });

  it("leaves fields, help and confirmation alone and restores focus on Back", () => {
    const { onHoldChange } = manager();
    const button = (name: string) => screen.getByRole("button", { name });
    fireEvent.click(button("Help"));
    expect(screen.getByText(/Alt\+Shift\+H/)).toBeVisible();
    hold();
    fireEvent.click(button("Back"));
    expect(button("Help")).toHaveFocus();
    fireEvent.click(button("Walk Park"));
    expect(button("Cancel")).toHaveFocus();
    hold();
    fireEvent.click(button("Cancel"));
    fireEvent.click(screen.getByRole("tab", { name: "Settings" }));
    screen.getByRole("textbox").focus();
    hold();
    expect(onHoldChange).not.toHaveBeenCalled();
  });
});
