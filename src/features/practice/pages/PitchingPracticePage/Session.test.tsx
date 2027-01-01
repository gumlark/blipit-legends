import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { Result } from "./Bullpen";
import { PitchMarks } from "./PitchMarks";
import { Session } from "./Session";

vi.mock("./PitchMarks", () => ({
  PitchMarks: vi.fn<typeof PitchMarks>(() => <g />),
}));

it("compares the selected throw with its own guide and starts a fresh set", () => {
  const original = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const start = vi.fn(),
    close = vi.fn();
  const aim = { x: 0, y: 0 };
  const pick: Result = {
    kind: "slider",
    aim,
    requested: aim,
    command: aim,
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
      />,
    );
    expect(screen.getByText("Set complete")).toBeVisible();
    expect(screen.getByText(/4 of 5/)).toBeVisible();
    expect(screen.getByText(/Pitch finished left/)).toBeVisible();
    expect(
      screen.getByText(
        /Aim inside.*After drawing inside.*After pitcher control inside.*At plate outside/,
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByText("1 · slider · Hit"));
    expect(screen.getByText(/Target hit/)).toBeVisible();
    expect(vi.mocked(PitchMarks).mock.calls.at(-1)![0].last).toBe(pick);
    expect(view.container.querySelectorAll("polyline")[0]).toHaveAttribute("points", "1,1 0,0");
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
