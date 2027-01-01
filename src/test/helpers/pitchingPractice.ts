import type { useDelivery } from "@feat/practice/pages/PitchingPracticePage/useDelivery";
import { vi } from "vitest";

/** Finish a delivery immediately, without loading a graphics context. */
export const instantDelivery =
  (cancel: () => void): typeof useDelivery =>
  () => ({
    phase: "ready",
    ratio: 1,
    canvas: { current: null },
    reducedMotion: false,
    picture: undefined,
    progress: 1,
    again: vi.fn(),
    set: vi.fn(),
    cancel,
    cue: vi.fn(),
    play: (_pitch, done) => done(),
  });
