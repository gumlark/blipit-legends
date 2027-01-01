import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { Result } from "./Bullpen";
import { Session } from "./Session";

it("compares the selected throw with its own guide, switches input and starts a fresh set", () => {
  const original = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const start = vi.fn(),
    close = vi.fn(),
    toggle = vi.fn(),
    swap = vi.fn();
  const aim = { x: 0, y: 0 };
  const pick: Result = {
    kind: "slider",
    aim,
    hit: true,
    quality: 100,
    spot: aim,
    goal: { ...aim, radius: 0.4 },
    control: "mouse",
    line: [{ x: 0, y: -2.8 }, aim],
    expected: [{ x: 1, y: -1 }, aim],
  };
  try {
    const view = render(
      <Session
        throws={[pick, pick, pick, pick, { ...pick, hit: false, spot: { x: -1, y: 0 } }]}
        drill="Four corners"
        start={start}
        close={close}
        left={false}
        swap={swap}
        tap={false}
        toggle={toggle}
      />,
    );
    expect(screen.getByText("Set complete")).toBeVisible();
    expect(screen.getByText(/4 of 5/)).toBeVisible();
    expect(screen.getByText(/pitch finished left/)).toBeVisible();
    fireEvent.click(screen.getByText("1 · slider · Hit"));
    expect(screen.getByText(/On target/)).toBeVisible();
    expect(view.container.querySelectorAll("polyline")[0]).toHaveAttribute("points", "1,1 0,0");
    fireEvent.click(screen.getByText("Tap to throw"));
    fireEvent.click(screen.getByText("Controls on left"));
    expect(toggle).toHaveBeenCalledOnce();
    expect(swap).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText("Low and away"));
    expect(start).toHaveBeenCalledWith("Low and away");
    fireEvent.click(screen.getByText("Back to mound"));
    expect(close).toHaveBeenCalledOnce();
    view.unmount();
  } finally {
    HTMLDialogElement.prototype.showModal = original;
    HTMLDialogElement.prototype.close = originalClose;
  }
});
