/** Made-up plays for tests of the director's queue and clock, which need no real movement. */
import type { PlayEvent } from "@feat/gameplay/context/playEvents";

import type { PlayScript } from "../timeline/playScript";

export const madeUpEvent = (seq: number, extra: object = {}): PlayEvent => {
  const before = { baseLayout: [0, 0, 0], pendingDecision: null };
  return {
    kind: "pitch",
    seq,
    result: null,
    batterId: "batter",
    pitcherId: "pitcher",
    inning: 1,
    battingTeam: 0,
    endsHalf: false,
    endsGame: false,
    before,
    after: before,
    ...extra,
  } as unknown as PlayEvent;
};

/** `count` pitches, numbered from 1. */
export const madeUpEvents = (count: number): PlayEvent[] =>
  Array.from({ length: count }, (_, i) => madeUpEvent(i + 1));

/** Four seconds of nothing: the pitch gets there at 1 and the outcome is public at 2. */
export const madeUpScript = (event: PlayEvent, extra: Partial<PlayScript> = {}): PlayScript => ({
  event,
  duration: 4,
  revealAt: 2,
  thrownAt: 1,
  significance: 0,
  highlight: [1, 3],
  actors: [],
  ball: [],
  spareBalls: [],
  cues: [{ t: 2, kind: "reveal" }],
  shots: [],
  hit: null,
  ...extra,
});
