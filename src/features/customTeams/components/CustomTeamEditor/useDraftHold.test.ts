import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { initEditorState } from "./editorState";
import { keepDraft } from "./keptDraft";
import { useDraftHold } from "./useDraftHold";

/** One lock for each name, first come first served, as in a browser. */
const makeLocks = () => {
  const queues = new Map<string, Promise<unknown>>();
  return {
    request: (name: string, { signal }: { signal: AbortSignal }, run: () => unknown) =>
      new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
        const before = queues.get(name) ?? Promise.resolve();
        const mine = before.then(() => (signal.aborted ? undefined : run()));
        queues.set(name, mine);
        mine.then(resolve, reject);
      }),
    query: async () => ({ held: [], pending: [] }),
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("gives a draft to one editor at a time, and to the next one once it closes", async () => {
  vi.stubGlobal("navigator", { locks: makeLocks() });
  const first = renderHook(() => useDraftHold(undefined));
  expect(first.result.current).toBe("asking");
  await waitFor(() => expect(first.result.current).toBe("mine"));

  const second = renderHook(() => useDraftHold(undefined));
  const other = renderHook(() => useDraftHold("t1"));
  await waitFor(() => expect(other.result.current).toBe("mine"));
  await waitFor(() => expect(second.result.current).toBe("elsewhere"));

  await act(async () => {
    first.unmount();
    second.unmount();
  });
  const third = renderHook(() => useDraftHold(undefined));
  await waitFor(() => expect(third.result.current).toBe("mine"));
});

it("writes the last changes before the next editor gets the draft", async () => {
  vi.stubGlobal("navigator", { locks: makeLocks() });
  const first = renderHook(() => useDraftHold(undefined));
  await waitFor(() => expect(first.result.current).toBe("mine"));
  const next = renderHook(() => {
    const hold = useDraftHold(undefined);
    return { hold, found: hold === "mine" ? localStorage.getItem("teamDraft:new") : null };
  });

  keepDraft(undefined, {
    teamId: "t1",
    state: { ...initEditorState(undefined), name: "Herons" },
  });
  expect(localStorage.getItem("teamDraft:new")).toBeNull();
  await act(async () => first.unmount());
  await waitFor(() => expect(next.result.current.hold).toBe("mine"));
  expect(next.result.current.found).toContain("Herons");
});

it("waits for an answer that a busy page hears only after the time is up", async () => {
  vi.useFakeTimers();
  try {
    const locks = makeLocks();
    // The lock is ours at once, but the page hears of it with the answer to its next question.
    let hear = () => {};
    const heard = new Promise<void>((resolve) => (hear = resolve));
    vi.stubGlobal("navigator", {
      locks: {
        request: (...[name, options, run]: Parameters<typeof locks.request>) =>
          locks.request(name, options, () => heard.then(() => !options.signal.aborted && run())),
        query: async () => {
          hear();
          await new Promise((resolve) => setTimeout(resolve, 100));
          return { held: [], pending: [] };
        },
      },
    });
    const { result } = renderHook(() => useDraftHold(undefined));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(result.current).toBe("mine");
  } finally {
    vi.useRealTimers();
  }
});

it("lets go as its page goes away, and asks again if that page is brought back", async () => {
  vi.stubGlobal("navigator", { locks: makeLocks() });
  const onScreen = (type: "pagehide" | "pageshow") =>
    window.dispatchEvent(Object.assign(new Event(type), { persisted: true }));
  const before = renderHook(() => useDraftHold(undefined));
  await waitFor(() => expect(before.result.current).toBe("mine"));

  // The page before isn't taken down in a reload. It only goes away.
  await act(async () => onScreen("pagehide"));
  const after = renderHook(() => useDraftHold(undefined));
  await waitFor(() => expect(after.result.current).toBe("mine"));

  await act(async () => onScreen("pageshow"));
  await waitFor(() => expect(before.result.current).toBe("elsewhere"));
});

it("starts again from the draft on the device when its page is brought back", async () => {
  vi.stubGlobal("navigator", { locks: makeLocks() });
  const holds: string[] = [];
  const { result } = renderHook(() => {
    const hold = useDraftHold(undefined);
    holds.push(hold);
    return hold;
  });
  await waitFor(() => expect(result.current).toBe("mine"));
  holds.length = 0;
  const onScreen = (type: "pagehide" | "pageshow") =>
    window.dispatchEvent(Object.assign(new Event(type), { persisted: true }));
  await act(async () => {
    onScreen("pagehide");
    onScreen("pageshow");
  });
  // "asking" closes the editor, so that it doesn't write what it had over another tab's changes.
  expect(holds).toEqual(["asking", "mine"]);
});

it("goes on at once in a browser without locks", () => {
  vi.stubGlobal("navigator", {});
  expect(renderHook(() => useDraftHold(undefined)).result.current).toBe("mine");
});
