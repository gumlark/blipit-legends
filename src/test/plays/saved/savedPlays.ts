import type { PlayEvent } from "@feat/gameplay/context/playEvents";

/** A play from a real game, with those around it that a test needs too. */
export interface SavedPlay {
  seed: number;
  /** The play itself. */
  event: PlayEvent;
  /** The ones that led up to it, the play itself, and what followed. */
  events: PlayEvent[];
}

type Part = { [key: string]: unknown };

/** What a file holds: of each state only what differs from the state before it in the list. */
export interface PackedPlay {
  seed: number;
  /** Which of the events is the play itself. */
  at: number;
  events: { play: Part; states: [before: Change, after: Change] }[];
}

interface Change {
  has: Part;
  gone?: string[];
}

/** What a game remembers of everything it has seen. It is most of a state, and few tests read it. */
const HISTORY = ["plays", "outLog", "playLog", "strikeoutLog", "pitcherGameLog", "decisionLog"];

const withoutHistory = (state: Part): Part =>
  Object.fromEntries(
    Object.entries(state).map(([key, value]) => {
      if (!HISTORY.includes(key) || !Array.isArray(value)) return [key, value];
      return [key, value.length > 0 && value.every(Array.isArray) ? value.map(() => []) : []];
    }),
  );

const change = (from: Part, to: Part): Change => {
  const has = Object.fromEntries(
    Object.entries(to).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(from[key]),
    ),
  );
  const gone = Object.keys(from).filter((key) => !(key in to));
  return gone.length > 0 ? { has, gone } : { has };
};

const changed = (from: Part, { has, gone = [] }: Change): Part => {
  const to = structuredClone({ ...from, ...has });
  for (const key of gone) delete to[key];
  return to;
};

export const pack = ({ seed, event, events }: SavedPlay, history = false): PackedPlay => {
  let last: Part = {};
  const next = (state: Part) => {
    const kept = JSON.parse(JSON.stringify(history ? state : withoutHistory(state))) as Part;
    const from = last;
    last = kept;
    return change(from, kept);
  };
  return {
    seed,
    at: events.indexOf(event),
    events: events.map(({ before, after, ...play }) => ({
      play,
      states: [next(before as unknown as Part), next(after as unknown as Part)],
    })),
  };
};

/**
 * The plays in a file of this folder, as new copies, so that a test may change them. Import the
 * file itself, so that a change to it runs the test.
 */
export const savedPlays = (file: unknown): SavedPlay[] =>
  (file as PackedPlay[]).map(({ seed, at, events }) => {
    let last: Part = {};
    const next = (state: Change) => (last = changed(last, state));
    const whole = events.map(({ play, states: [before, after] }) => ({
      ...structuredClone(play),
      before: next(before),
      after: next(after),
    })) as unknown as PlayEvent[];
    return { seed, event: whole[at], events: whole };
  });
