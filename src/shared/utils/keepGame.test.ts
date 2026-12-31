import { expect, it, vi } from "vitest";

import { askToKeepGame, KEEP_MS, keepGameWhenAsked } from "./keepGame";

it("tells whether every game that listens could be saved", async () => {
  expect(await askToKeepGame()).toBe(true);
  const keep = vi.fn<() => boolean | void | Promise<boolean>>();
  const stop = keepGameWhenAsked(keep);
  expect(await askToKeepGame()).toBe(true);
  keep.mockReturnValue(false);
  expect(await askToKeepGame()).toBe(false);
  keep.mockResolvedValue(false);
  expect(await askToKeepGame()).toBe(false);
  stop();
  expect(await askToKeepGame()).toBe(true);
  expect(keep).toHaveBeenCalledTimes(3);
});

it("doesn't wait for ever for a save that never ends", async () => {
  vi.useFakeTimers();
  const stop = keepGameWhenAsked(() => new Promise<boolean>(() => {}));
  const answer = askToKeepGame();
  await vi.advanceTimersByTimeAsync(KEEP_MS);
  expect(await answer).toBe(false);
  stop();
  vi.useRealTimers();
});
