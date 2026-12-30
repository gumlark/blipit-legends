import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { usePausedByUser } from "./keptPause";

const goTo = (path: string, key: string) => window.history.replaceState({ key }, "", path);

/** What is left when the page goes away at once, without anything being unmounted. */
const pauseAndReload = () => {
  const { result, unmount } = renderHook(usePausedByUser);
  act(() => result.current[1](true));
  const left = { ...sessionStorage };
  unmount();
  Object.assign(sessionStorage, left);
};

describe("usePausedByUser", () => {
  beforeEach(() => {
    sessionStorage.clear();
    goTo("/game", "first");
  });

  it("starts running, and stays paused through a reload", () => {
    expect(renderHook(usePausedByUser).result.current[0]).toBe(false);
    pauseAndReload();
    expect(renderHook(usePausedByUser).result.current[0]).toBe(true);
  });

  it("forgets the pause when the game goes on or somebody leaves it", () => {
    const { result, unmount } = renderHook(usePausedByUser);
    act(() => result.current[1](true));
    act(() => result.current[1](false));
    expect(sessionStorage).toHaveLength(0);
    act(() => result.current[1](true));
    unmount();
    expect(sessionStorage).toHaveLength(0);
  });

  it("does not pause a game that was started since, or another one", () => {
    pauseAndReload();
    goTo("/game", "second");
    expect(renderHook(usePausedByUser).result.current[0]).toBe(false);
    pauseAndReload();
    goTo("/game/league/1", "second");
    expect(renderHook(usePausedByUser).result.current[0]).toBe(false);
  });
});
