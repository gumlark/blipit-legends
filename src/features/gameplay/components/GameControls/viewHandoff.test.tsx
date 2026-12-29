import * as React from "react";

import { type GameView, useViewSwitcher } from "@blipit/broadcast/components/ViewSwitcher";
import {
  GameProviderWrapper,
  useAuthoritativeGameContext,
  useGameContext,
  usePlayEvents,
} from "@feat/gameplay/context/index";
import {
  PresentationProvider,
  type PresentationSource,
  usePresentationGate,
} from "@feat/gameplay/context/presentation";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

function setup(first: GameView) {
  const user = userEvent.setup();
  const changed = vi.fn();
  const listeners = new Set<() => void>();
  let snapshot = { revealedSeq: 0, settled: true, unfolding: false, replaying: false };
  const source: PresentationSource = {
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    snapshot: () => snapshot,
  };
  const tick = (patch: Partial<typeof snapshot>) =>
    act(() => {
      snapshot = { ...snapshot, ...patch };
      listeners.forEach((notify) => notify());
    });

  function Toolbar() {
    const [view, setView] = React.useState(first);
    const [more, setMore] = React.useState(true);
    const gate = usePresentationGate()!;
    const live = useAuthoritativeGameContext();
    const shown = useGameContext();
    const events = usePlayEvents();
    const picker = useViewSwitcher(
      {
        view,
        onViewChange(next) {
          changed(next);
          setView(next);
        },
      },
      { playing: !!gate.playing, paused: true, game: "demo" },
    );
    const { attach } = gate;
    React.useEffect(() => {
      attach(source);
      return () => attach(null);
    }, [attach, view]);
    return (
      <>
        <button onClick={() => live.dispatch({ type: "strike", payload: { swung: true } })}>
          Pitch
        </button>
        <button onClick={() => setMore(!more)}>More</button>
        <div key={view}>{more && picker}</div>
        <div data-testid="count">{[live.strikes, shown.strikes, events.length].join("/")}</div>
      </>
    );
  }

  render(
    <GameProviderWrapper>
      <PresentationProvider active instant={false}>
        <Toolbar />
      </PresentationProvider>
    </GameProviderWrapper>,
  );
  return { user, changed, tick };
}

const tv = () => screen.getByRole("radio", { name: "TV (3D)" });
const radio = () => screen.getByRole("radio", { name: "Radio" });
const field = () => screen.getByRole("checkbox", { name: "Show field" });
const count = () => screen.getByTestId("count").textContent;

describe("handing off a live play", () => {
  beforeEach(() => localStorage.clear());

  it.each(["classic", "broadcast"] as const)(
    "holds a paused %s pitch through release, reveal and the last runner",
    async (first) => {
      const { user, changed, tick } = setup(first);
      await user.click(screen.getByRole("button", { name: "Pitch" }));
      tick({ settled: false });
      expect(count()).toBe("1/0/1");
      const before = localStorage.getItem("broadcastSettings");
      const toTV = first === "classic";
      await user.click(toTV ? tv() : radio());
      expect(screen.getByText(/Resume to finish/)).toBeVisible();
      expect(changed).not.toHaveBeenCalled();
      expect(localStorage.getItem("broadcastSettings")).toBe(before);
      expect(count()).toBe("1/0/1");
      tick({ revealedSeq: 1, settled: true, unfolding: true });
      expect(count()).toBe("1/1/1");
      expect(changed).not.toHaveBeenCalled();
      tick({ unfolding: false });
      expect(changed).toHaveBeenCalledTimes(1);
      expect(changed).toHaveBeenCalledWith(toTV ? "broadcast" : "classic");
      expect(toTV ? tv() : radio()).toHaveFocus();
      expect(count()).toBe("1/1/1");
    },
  );

  it("preserves Show field focus across both replacements and waits for replay", async () => {
    const { user, tick, changed } = setup("classic");
    tick({ replaying: true });
    field().focus();
    await user.keyboard(" ");
    expect(changed).not.toHaveBeenCalled();
    expect(field()).toBeChecked();
    tick({ replaying: false });
    expect(field()).not.toBeChecked();
    expect(field()).toHaveFocus();
    await user.keyboard(" ");
    expect(field()).toBeChecked();
    expect(field()).toHaveFocus();
  });

  it("allows cancellation and keeps a later request when More closes without stealing focus", async () => {
    const { user, tick, changed } = setup("classic");
    tick({ settled: false });
    await user.click(tv());
    await user.click(screen.getByRole("button", { name: "Cancel switch" }));
    expect(radio()).toHaveFocus();
    tick({ settled: true });
    expect(changed).not.toHaveBeenCalled();
    tick({ settled: false });
    await user.click(field());
    const more = screen.getByRole("button", { name: "More" });
    await user.click(more);
    tick({ settled: true });
    expect(changed).toHaveBeenCalledWith("broadcast");
    expect(more).toHaveFocus();
  });
});
