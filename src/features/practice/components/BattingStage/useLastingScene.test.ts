import { useBroadcastScene } from "@blipit/broadcast/hooks/useBroadcastScene";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useLastingScene } from "./useLastingScene";

vi.mock("@blipit/broadcast/hooks/useBroadcastScene", () => ({ useBroadcastScene: vi.fn() }));

const attempts = () => vi.mocked(useBroadcastScene).mock.lastCall![0].attempt;
let hidden = false;
const lookAway = (away: boolean) =>
  act(() => {
    hidden = away;
    document.dispatchEvent(new Event("visibilitychange"));
  });

beforeEach(() => {
  hidden = false;
  vi.useFakeTimers({ toFake: ["performance"] });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const open = () => {
  const onLost = vi.fn();
  const phase = (next: string) => {
    vi.mocked(useBroadcastScene).mockReturnValue({ phase: next } as never);
    rerender();
  };
  vi.mocked(useBroadcastScene).mockReturnValue({ phase: "loading" } as never);
  const options = { onLost } as unknown as Parameters<typeof useLastingScene>[0];
  const { result, rerender } = renderHook(() => useLastingScene(options));
  return { onLost, phase, result };
};

describe("a picture that goes away", () => {
  it("starts again on return when it went in the background", () => {
    const { onLost, phase, result } = open();
    phase("ready");
    lookAway(true);
    phase("failed");
    expect(onLost).toHaveBeenCalledOnce();
    // Nobody sees it yet.
    expect(attempts()).toBe(0);
    lookAway(false);
    expect(attempts()).toBe(1);
    // No message that it failed.
    expect(result.current.status.phase).toBe("loading");
  });

  it("starts again when that is only noticed on return, every time", () => {
    const { onLost, phase } = open();
    for (const attempt of [1, 2]) {
      phase("ready");
      lookAway(true);
      lookAway(false);
      vi.advanceTimersByTime(1000);
      phase("failed");
      expect(attempts()).toBe(attempt);
      phase("loading");
    }
    expect(onLost).toHaveBeenCalledTimes(2);
  });

  it("starts again when the player leaves during the loading", () => {
    const { phase } = open();
    for (const attempt of [1, 2]) {
      lookAway(true);
      phase("failed");
      lookAway(false);
      expect(attempts()).toBe(attempt);
      phase("loading");
    }
  });

  it("tries once for each return, and then asks", () => {
    const { phase, result } = open();
    lookAway(true);
    lookAway(false);
    phase("failed");
    phase("loading");
    phase("failed");
    expect(attempts()).toBe(1);
    expect(result.current.status.phase).toBe("failed");
  });

  it("asks also when the next try fails before anybody sees it loading", () => {
    const { phase, result } = open();
    lookAway(true);
    lookAway(false);
    phase("failed");
    expect(result.current.status.phase).toBe("loading");
    phase("failed");
    expect(attempts()).toBe(1);
    expect(result.current.status.phase).toBe("failed");
  });

  it("leaves it to the player when it went in plain view, or never came", () => {
    const { onLost, phase, result } = open();
    phase("failed");
    expect(onLost).not.toHaveBeenCalled();
    expect(attempts()).toBe(0);
    expect(result.current.status.phase).toBe("failed");
    act(() => result.current.tryAgain());
    expect(attempts()).toBe(1);
    phase("ready");
    vi.advanceTimersByTime(6000);
    phase("failed");
    expect(onLost).toHaveBeenCalledOnce();
    expect(attempts()).toBe(1);
  });
});
