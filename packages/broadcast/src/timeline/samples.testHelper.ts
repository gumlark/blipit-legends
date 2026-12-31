import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";

import samples from "../../../../src/test/plays/classic-samples.json";

export type SampleName = keyof typeof samples;

/**
 * One play of the kind a test needs, without playing a game for it, and the one that came after
 * it. Every call gives new copies, so a test may change them. Kept in `src/test/plays`.
 */
export const samplePair = (name: SampleName): PlayEvent[] =>
  structuredClone(samples[name]) as unknown as PlayEvent[];

/** The same play alone. */
export const samplePlay = (name: SampleName): PlayEvent => samplePair(name)[0];

/** A pitch alone, with whatever has to be different about it. */
export const samplePitch = (name: SampleName, change: Partial<PitchEvent> = {}): PitchEvent => {
  const event = samplePlay(name);
  if (event.kind !== "pitch") throw new Error(`${name} is no pitch`);
  return { ...event, ...change };
};
