import { describe, expect, it } from "vitest";

import { renderFieldSound } from "./fieldSounds";

const RATE = 16000;

const loudness = (samples: Float32Array, from: number, to: number): number => {
  const part = samples.slice(Math.floor(from * RATE), Math.floor(to * RATE));
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
};

describe("the hiss of a pitch", () => {
  // The last two are practice, where the ball may come in slower than life.
  it.each([0.4, 0.5, 0.9, 1.75])("swells until the ball is there after %s s", (seconds) => {
    const samples = renderFieldSound("pitch_hiss", 0, RATE, seconds);
    const at = (share: number) => loudness(samples, seconds * (share - 0.1), seconds * share);
    expect(samples.length / RATE).toBeCloseTo(seconds + 0.05, 2);
    expect(at(1)).toBeGreaterThan(at(0.8) * 1.5);
    expect(at(0.8)).toBeGreaterThan(at(0.4) * 1.3);
    expect(at(1)).toBeGreaterThan(at(0.2) * 5);
    expect(loudness(samples, seconds + 0.03, seconds + 0.05)).toBeLessThan(at(1) / 4);
  });

  it("stays well below the bat and the mitt", () => {
    const peak = (sound: "pitch_hiss" | "pitch_effort" | "bat_solid" | "glove_pop") =>
      renderFieldSound(sound, 0, RATE).reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    for (const quiet of ["pitch_hiss", "pitch_effort"] as const)
      for (const loud of ["bat_solid", "glove_pop"] as const)
        expect(peak(quiet)).toBeLessThan(peak(loud) * 0.6);
  });
});
