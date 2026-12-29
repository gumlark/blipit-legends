import type { PlayEvent } from "@feat/gameplay/context/index";
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useFreshPlays } from "./useFreshPlays";

const upTo = (last: number) =>
  Array.from({ length: last }, (_, i) => ({ seq: i + 1 }) as PlayEvent);

it("hands over nothing from before the view was opened, and then each play once", () => {
  const onPlays = vi.fn();
  const { rerender } = renderHook(({ events }) => useFreshPlays(events, onPlays), {
    initialProps: { events: upTo(50) },
  });
  expect(onPlays).not.toHaveBeenCalled();
  rerender({ events: upTo(51) });
  rerender({ events: upTo(51) });
  rerender({ events: upTo(53) });
  expect(onPlays.mock.calls.map(([fresh]) => fresh.map((e: PlayEvent) => e.seq))).toEqual([
    [51],
    [52, 53],
  ]);
});

it("begins with the first play of a game that has none yet", () => {
  const onPlays = vi.fn();
  const { rerender } = renderHook(({ events }) => useFreshPlays(events, onPlays), {
    initialProps: { events: upTo(0) },
  });
  rerender({ events: upTo(1) });
  expect(onPlays).toHaveBeenCalledTimes(1);
});
