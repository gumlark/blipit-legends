import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import LiveManager, { type LiveManagerProps, type ManagerCall } from "./index";

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const tab = (name: string) => screen.getByRole("tab", { name });

function setup(overrides: Partial<LiveManagerProps> = {}) {
  const steal = vi.fn();
  const walk = vi.fn();
  const props: LiveManagerProps = {
    team: "Georgia",
    role: "bat",
    score: "GEG 2 · TAV 2",
    inning: "Top 7",
    count: "1 out · 1–1",
    bases: "Lee on first",
    headline: "Park at bat",
    calls: [{ id: "steal", label: "Steal second with Lee", primary: true, onChoose: steal }],
    lineupCalls: [
      {
        id: "replace",
        label: "Pinch hit for Park",
        onChoose: vi.fn(),
        confirm: { title: "Send Chen in?", detail: "Park cannot return.", action: "Send Chen in" },
      },
    ],
    lineup: <p>Park batting, Chen on deck</p>,
    settings: <button type="button">Questions on</button>,
    held: false,
    onHoldChange: vi.fn(),
    onConfirmChange: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  const view = render(<LiveManager {...props} />);
  const change = (next: Partial<LiveManagerProps>) =>
    view.rerender(<LiveManager {...props} {...next} />);
  const offer: ManagerCall = {
    id: "walk",
    label: "Walk Park",
    onChoose: walk,
    confirm: {
      title: "Walk Park intentionally?",
      detail: "Lee scores from third. The home team wins.",
      action: "Walk Park and end game",
    },
  };
  return { ...props, change, steal, walk, offer, unmount: view.unmount };
}

describe("Live manager", () => {
  it("shows the presented game live and keeps an explicit hold distinct from help", () => {
    const { change, onClose, onHoldChange, onConfirmChange } = setup({ broadcast: true });
    const panel = screen.getByRole("region", { name: "Manager" });
    expect(screen.getByRole("heading", { name: "Manager" })).toHaveFocus();
    expect(panel).toHaveTextContent("Live");
    expect(panel).toHaveTextContent("Georgia batting");
    expect(panel).toHaveTextContent("GEG 2 · TAV 2");
    expect(panel).toHaveTextContent("Top 7");
    expect(panel).toHaveTextContent("1 out · 1–1");
    expect(panel).toHaveTextContent("Lee on first");
    expect(onHoldChange).not.toHaveBeenCalled();
    fireEvent.click(button("Hold"));
    expect(onHoldChange).toHaveBeenCalledWith(true);
    change({ held: true });
    fireEvent.click(button("Help"));
    expect(onConfirmChange).toHaveBeenCalledWith(true);
    expect(screen.getByRole("heading", { name: "Manager help" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(button("Help")).toHaveFocus();
    expect(onConfirmChange).toHaveBeenLastCalledWith(false);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(button("Resume"));
    expect(onHoldChange).toHaveBeenLastCalledWith(false);
    fireEvent.keyDown(button("Help"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps the selected call and the separate way out, with reasons and keyboard tabs", () => {
    const { change, calls, steal } = setup();
    const cancel = vi.fn();
    const press = button("Steal second with Lee");
    fireEvent.click(press);
    expect(steal).toHaveBeenCalledOnce();
    change({
      status: "Queued for next pitch · Steal second with Lee",
      calls: [
        { ...calls[0], selected: true, reason: "Lee is running." },
        { id: "bunt", label: "Bunt", reason: "Lee is running.", onChoose: vi.fn() },
        { id: "cancel", label: "Cancel steal", onChoose: cancel },
      ],
    });
    expect(screen.getByRole("status")).toHaveTextContent("Queued for next pitch");
    expect(press).toHaveTextContent("Queued");
    expect(press).toBeEnabled();
    expect(press).toHaveAttribute("aria-disabled", "true");
    expect(press).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(press);
    expect(steal).toHaveBeenCalledOnce();
    expect(button("Bunt")).toHaveAccessibleDescription("Lee is running.");
    expect(button("Bunt")).toBeDisabled();
    fireEvent.keyDown(tab("Bat"), { key: "ArrowRight" });
    expect(tab("Lineup")).toHaveFocus();
    fireEvent.keyDown(tab("Lineup"), { key: "End" });
    expect(tab("Settings")).toHaveFocus();
    expect(button("Questions on")).toBeVisible();
    fireEvent.keyDown(tab("Settings"), { key: "Home" });
    expect(tab("Bat")).toHaveFocus();
    expect(button(/Steal second with Lee/)).toHaveTextContent("Queued");
    fireEvent.click(button("Cancel steal"));
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("keeps dispatch bound to the same choice as the press began", () => {
    const { steal, change, calls } = setup();
    const newChoice = vi.fn();
    fireEvent.pointerDown(button("Steal second with Lee"));
    change({ calls: [{ ...calls[0], onChoose: newChoice }] });
    fireEvent.click(button("Steal second with Lee"), { detail: 1 });
    expect(steal).toHaveBeenCalledOnce();
    expect(newChoice).not.toHaveBeenCalled();
    fireEvent.pointerDown(button("Steal second with Lee"));
    change({ count: "1 out · 1–2" });
    fireEvent.click(button("Steal second with Lee"), { detail: 1 });
    expect(steal).toHaveBeenCalledOnce();
    expect(newChoice).not.toHaveBeenCalled();
  });

  it("keeps the reader's place through a live update and distinguishes applied and default calls", () => {
    const { change, calls } = setup();
    const body = screen.getByTestId("live-manager-content");
    const call = button("Steal second with Lee");
    call.focus();
    body.scrollTop = 105;
    change({
      count: "1 out · 1–2",
      calls: [
        { ...calls[0], state: "applied", hint: "Replaces a bunt." },
        { id: "normal", label: "Normal", state: "default", onChoose: vi.fn() },
      ],
    });
    expect(screen.getByTestId("live-manager-content").scrollTop).toBe(105);
    expect(call).toHaveFocus();
    expect(call).toHaveTextContent("Applied");
    expect(call).toHaveAccessibleDescription("Replaces a bunt.");
    expect(button(/Normal/)).toHaveTextContent("Default");
  });

  it("blocks an opening double tap, explains the consequence and confirms exactly once", () => {
    const { change, offer, walk, onConfirmChange } = setup();
    change({ role: "field", calls: [offer] });
    expect(tab("Field")).toHaveAttribute("aria-selected", "true");
    fireEvent.click(button("Walk Park"), { detail: 1 });
    expect(button("Cancel")).toHaveFocus();
    expect(screen.getByText(offer.confirm!.detail)).toBeVisible();
    fireEvent.click(button("Walk Park and end game"), { detail: 2 });
    expect(walk).not.toHaveBeenCalled();
    const substitute = vi.fn();
    change({ role: "field", calls: [{ ...offer, onChoose: substitute }] });
    fireEvent.click(button("Walk Park and end game"));
    expect(walk).toHaveBeenCalledOnce();
    expect(substitute).not.toHaveBeenCalled();
    expect(vi.mocked(onConfirmChange).mock.calls).toEqual([[true], [false]]);
  });

  it("holds a stale choice for review, with a single-level Escape and no substitution", () => {
    const { change, onClose, lineupCalls, onConfirmChange } = setup({ initialTab: "lineup" });
    fireEvent.click(button("Pinch hit for Park"));
    expect(button("Cancel")).toHaveFocus();
    change({ lineupCalls: [{ ...lineupCalls![0], reason: "Chen is no longer available." }] });
    expect(button("Send Chen in")).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Chen is no longer available.");
    fireEvent.keyDown(button("Cancel"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(onConfirmChange).toHaveBeenLastCalledWith(false);
    expect(tab("Lineup")).toHaveFocus();
    expect(lineupCalls![0].onChoose).not.toHaveBeenCalled();
  });

  it("returns focus to the exact choice on Cancel and releases a help hold on unmount", () => {
    const { onConfirmChange, unmount } = setup({ initialTab: "lineup" });
    fireEvent.click(button("Pinch hit for Park"));
    fireEvent.click(button("Cancel"));
    expect(button("Pinch hit for Park")).toHaveFocus();
    fireEvent.click(button("Help"));
    unmount();
    expect(vi.mocked(onConfirmChange).mock.calls).toEqual([[true], [false], [true], [false]]);
  });

  it("hides calls until the play ends and keeps the path back to a held question", () => {
    const finish = vi.fn();
    const { onClose } = setup({
      waiting: "The next pitch will wait.",
      onFinishPlay: finish,
      backToQuestion: "6.2 s",
    });
    expect(screen.getByRole("heading", { name: "After this play" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Steal/ })).toBeNull();
    fireEvent.click(button("Finish play"));
    expect(finish).toHaveBeenCalledOnce();
    fireEvent.click(button(/Back to question/));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
