import * as React from "react";

import { afterPaint } from "@shared/utils/afterPaint";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import WorkingWindow from "./index";

describe("WorkingWindow", () => {
  it("is named after what is happening, and Escape doesn't close it", () => {
    render(<WorkingWindow>Saving your team…</WorkingWindow>);
    const dialog = screen.getByRole("dialog", { name: "Saving your team…" });
    expect(dialog).toHaveAttribute("open");
    expect(fireEvent.keyDown(dialog, { key: "Escape" })).toBe(false);
    expect(fireEvent(dialog, new Event("cancel", { cancelable: true }))).toBe(false);
    expect(fireEvent.keyDown(dialog, { key: "Tab" })).toBe(true);
  });
});

describe("afterPaint", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("waits for a frame to be drawn", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => frames.push(draw));
    const done = vi.fn();
    const wait = afterPaint().then(done);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(done).not.toHaveBeenCalled();
    frames[0](0);
    expect(done).not.toHaveBeenCalled();
    await wait;
  });

  it("goes on without one when the page is out of sight", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0);
    await afterPaint();
  });
});
