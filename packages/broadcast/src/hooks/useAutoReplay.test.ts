import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Director, DirectorSnapshot } from "../director/Director";
import { useAutoReplay } from "./useAutoReplay";

let stage: HTMLElement;
beforeEach(() => {
  stage = document.body.appendChild(document.createElement("section"));
  return () => stage.remove();
});

type Shown = Pick<DirectorSnapshot, "clip" | "replayComing">;
const COMING: Shown = { clip: null, replayComing: true };
const SHOWING: Shown = { clip: { kind: "auto" } as DirectorSnapshot["clip"], replayComing: false };
const LIVE: Shown = { clip: null, replayComing: false };

/** The hook beside a director who has a replay to drop, until it is dropped. */
const setUp = (shown = SHOWING) => {
  let replay = shown !== LIVE;
  const director = {
    dropAutoReplay: vi.fn<Director["dropAutoReplay"]>(() => {
      const had = replay;
      replay = false;
      return had;
    }),
    skip: vi.fn<Director["skip"]>(),
  };
  const onSkip = vi.fn();
  const ref = { current: stage };
  const hook = renderHook(
    ({ wanted, show }) =>
      useAutoReplay({
        director: director as unknown as Director,
        show: show as DirectorSnapshot,
        stage: ref,
        wanted,
        onSkip,
      }),
    { initialProps: { wanted: true, show: shown } },
  );
  return { ...hook, director, onSkip, replaying: () => replay };
};

describe("an automatic replay", () => {
  it.each([
    ["on its way", COMING],
    ["showing", SHOWING],
  ])("makes room at once for a decision or the viewer's own camera (%s)", (_, show) => {
    const { rerender, replaying } = setUp(show);
    expect(replaying()).toBe(true);
    rerender({ wanted: false, show });
    expect(replaying()).toBe(false);
  });

  it("makes room as soon as it comes up during a decision", () => {
    const { rerender, director } = setUp(LIVE);
    rerender({ wanted: false, show: LIVE });
    director.dropAutoReplay.mockClear();
    rerender({ wanted: false, show: COMING });
    expect(director.dropAutoReplay).toHaveBeenCalledTimes(1);
  });

  it("is told from one the viewer asked for", () => {
    const { result, rerender } = setUp();
    expect(result.current.autoReplay).toBe(true);
    rerender({ wanted: true, show: { ...LIVE, clip: { kind: "manual" } as Shown["clip"] } });
    expect(result.current.autoReplay).toBe(false);
  });

  it.each([
    ["a press on the picture", () => stage.dispatchEvent(new Event("pointerdown"))],
    ["any key", () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "x" }))],
  ])("ends with %s", (_, press) => {
    const { replaying, director } = setUp();
    act(() => void press());
    expect(replaying()).toBe(false);
    expect(director.skip).not.toHaveBeenCalled();
  });

  it("does not let the press that ends it land on what comes up under it", () => {
    const { replaying } = setUp();
    const picture = stage.appendChild(document.createElement("div"));
    const mine = stage.appendChild(document.createElement("button"));
    const newcomer = stage.appendChild(document.createElement("button"));
    const clicked = vi.fn();
    mine.addEventListener("click", () => clicked("mine"));
    newcomer.addEventListener("click", () => clicked("newcomer"));
    const press = (from: Element, to: Element) =>
      act(() => {
        from.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        to.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
      });
    press(picture, newcomer);
    expect(replaying()).toBe(false);
    expect(clicked).not.toHaveBeenCalled();
    // The next press is meant for it, and so is one that began on the button.
    press(newcomer, newcomer);
    expect(clicked).toHaveBeenLastCalledWith("newcomer");
    const again = setUp();
    press(mine, mine);
    expect(again.replaying()).toBe(false);
    expect(clicked).toHaveBeenLastCalledWith("mine");
  });

  it.each([true, false])("is all that Next play ends (finger or mouse: %s)", (pointer) => {
    const { result, replaying, director, onSkip } = setUp();
    if (pointer) act(() => void stage.dispatchEvent(new Event("pointerdown")));
    act(() => result.current.skip());
    expect(replaying()).toBe(false);
    expect(director.skip).not.toHaveBeenCalled();
    expect(onSkip).not.toHaveBeenCalled();
    act(() => result.current.skip());
    expect(director.skip).toHaveBeenCalledTimes(1);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
