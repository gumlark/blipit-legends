import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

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
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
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

it("goes on at once in a browser without locks", () => {
  vi.stubGlobal("navigator", {});
  expect(renderHook(() => useDraftHold(undefined)).result.current).toBe("mine");
});
