import * as React from "react";

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Director, REPLAY_COMES_IN } from "../director/Director";
import { replaysFor } from "../director/replays";
import { handPlays, handState } from "../testing/handPlays.testHelper";
import { useAutoReplay } from "./useAutoReplay";

const options = { pacing: "realistic", enabled: true, deciding: false } as const;
const [homeRun, next] = handPlays(
  handState({ pitchKey: 7 }),
  { result: "homerun" },
  { outcome: "ball" },
);

let stage: HTMLElement;
beforeEach(() => {
  stage = document.body.appendChild(document.createElement("section"));
  return () => stage.remove();
});

/** A big play is over and its replay is on its way, with the next play already waiting. */
const setUp = () => {
  const director = new Director(
    "realistic",
    { onOver: (script) => replaysFor(script, options) },
    homeRun.seq - 1,
  );
  director.enqueue([homeRun]);
  while (!director.snapshot().replayComing) director.advance(0.05);
  director.enqueue([next]);
  const onSkip = vi.fn();
  const hook = renderHook(
    ({ wanted }) => {
      const show = React.useSyncExternalStore(director.subscribe, director.snapshot);
      const ref = React.useRef(stage);
      return useAutoReplay({ director, show, stage: ref, wanted, onSkip });
    },
    { initialProps: { wanted: true } },
  );
  const begin = () => act(() => director.advance(REPLAY_COMES_IN + 0.01));
  const replaying = () => {
    const now = director.snapshot();
    return now.replaying || now.replayComing;
  };
  const nextPlayIsOn = () => {
    act(() => director.advance(0.05));
    return director.frame()?.script.event === next && !director.snapshot().settled;
  };
  return { ...hook, onSkip, begin, replaying, nextPlayIsOn };
};

describe("an automatic replay", () => {
  it.each(["on its way", "showing"])(
    "makes room at once for a decision or the viewer's own camera (%s)",
    (when) => {
      const { rerender, begin, replaying } = setUp();
      if (when === "showing") begin();
      expect(replaying()).toBe(true);
      rerender({ wanted: false });
      expect(replaying()).toBe(false);
    },
  );

  it.each([
    ["a press on the picture", () => stage.dispatchEvent(new Event("pointerdown"))],
    ["any key", () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "x" }))],
  ])("ends with %s", (_, press) => {
    const { result, begin, replaying, nextPlayIsOn } = setUp();
    begin();
    expect(result.current.autoReplay).toBe(true);
    act(() => void press());
    expect(replaying()).toBe(false);
    expect(nextPlayIsOn()).toBe(true);
  });

  it("does not let the press that ends it land on what comes up under it", () => {
    const { begin, replaying } = setUp();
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
    begin();
    press(picture, newcomer);
    expect(replaying()).toBe(false);
    expect(clicked).not.toHaveBeenCalled();
    // The next press is meant for it, and so is one that began on the button.
    press(newcomer, newcomer);
    expect(clicked).toHaveBeenLastCalledWith("newcomer");
    const again = setUp();
    again.begin();
    press(mine, mine);
    expect(again.replaying()).toBe(false);
    expect(clicked).toHaveBeenLastCalledWith("mine");
  });

  it.each([true, false])("is all that Next play ends (finger or mouse: %s)", (pointer) => {
    const { result, begin, onSkip, nextPlayIsOn } = setUp();
    begin();
    if (pointer) act(() => void stage.dispatchEvent(new Event("pointerdown")));
    act(() => result.current.skip());
    expect(onSkip).not.toHaveBeenCalled();
    expect(nextPlayIsOn()).toBe(true);
    act(() => result.current.skip());
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
