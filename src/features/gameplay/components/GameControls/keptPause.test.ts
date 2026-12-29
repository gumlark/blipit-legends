import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePausedByUser } from "./keptPause";

const openedAt = (path: string) =>
  vi
    .spyOn(performance, "getEntriesByType")
    .mockReturnValue([{ name: `http://localhost${path}` } as PerformanceEntry]);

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
    window.history.replaceState(null, "", "/game");
    openedAt("/game");
  });
  afterEach(() => vi.restoreAllMocks());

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
    openedAt("/exhibition/new");
    expect(renderHook(usePausedByUser).result.current[0]).toBe(false);
    pauseAndReload();
    openedAt("/game/league/1");
    window.history.replaceState(null, "", "/game/league/1");
    expect(renderHook(usePausedByUser).result.current[0]).toBe(false);
  });
});
