import * as React from "react";

import { type GameView, useViewSwitcher } from "@blipit/broadcast/components/ViewSwitcher";
import { type GameEngine, throwPitch } from "@feat/gameplay/context/engine";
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

import { makeIdleEngine, WATCHING } from "@test/helpers/engine";

/** Every pitch is a strike. */
const strike: GameEngine["act"] = (game) => ({
  game: { ...game, view: { ...game.view, strikes: game.view.strikes + 1 } },
  lines: [],
  events: [
    { kind: "pickoff", before: game.view } as ReturnType<GameEngine["act"]>["events"][number],
  ],
});

function setup(first: GameView) {
  const user = userEvent.setup();
  const changed = vi.fn();
  const listeners = new Set<() => void>();
  // The start of the game is the first event, and it has been shown.
  let snapshot = { revealedSeq: 1, settled: true, unfolding: false, replaying: false };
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
    React.useEffect(() => {
      live.dispatch({ type: "setTeams", payload: { teams: ["A", "B"], engineSeed: 1 } });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps -- the game starts once
    const { attach } = gate;
    React.useEffect(() => {
      attach(source);
      return () => attach(null);
    }, [attach, view]);
    return (
      <>
        <button onClick={() => live.dispatch(throwPitch(WATCHING))}>Pitch</button>
        <button onClick={() => setMore(!more)}>More</button>
        <div key={view}>{more && picker}</div>
        <div data-testid="count">{[live.strikes, shown.strikes, events.length].join("/")}</div>
      </>
    );
  }

  render(
    <GameProviderWrapper gameEngine={makeIdleEngine({ act: strike })}>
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
      expect(count()).toBe("1/0/2");
      const before = localStorage.getItem("broadcastSettings");
      const toTV = first === "classic";
      await user.click(toTV ? tv() : radio());
      expect(screen.getByText(/Resume to finish/)).toBeVisible();
      expect(changed).not.toHaveBeenCalled();
      expect(localStorage.getItem("broadcastSettings")).toBe(before);
      expect(count()).toBe("1/0/2");
      tick({ revealedSeq: 2, settled: true, unfolding: true });
      expect(count()).toBe("1/1/2");
      expect(changed).not.toHaveBeenCalled();
      tick({ unfolding: false });
      expect(changed).toHaveBeenCalledTimes(1);
      expect(changed).toHaveBeenCalledWith(toTV ? "broadcast" : "classic");
      expect(toTV ? tv() : radio()).toHaveFocus();
      expect(count()).toBe("1/1/2");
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
