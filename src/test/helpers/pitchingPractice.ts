import type { useDelivery } from "@feat/practice/pages/PitchingPracticePage/useDelivery";
import { vi } from "vitest";

/** Finish a delivery immediately, without loading a graphics context. */
export const instantDelivery = (cancel: () => void): typeof useDelivery => {
  const cue = vi.fn();
  return () => ({
    phase: "ready",
    ratio: 1,
    canvas: { current: null },
    reducedMotion: false,
    picture: undefined,
    progress: 1,
    again: vi.fn(),
    set: vi.fn(),
    cancel,
    cue,
    play: (_pitch, done) => done(),
  });
};
