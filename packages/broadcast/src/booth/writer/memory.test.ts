import type { PlayEvent } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { makeNamedMatchup } from "../testing/transcript";
import { createMemory } from "./memory";

/** Three batters in the half, and every one of them out. */
const wentInOrder = (events: PlayEvent[], last: PlayEvent): boolean => {
  const batters = events.filter(
    (event) =>
      event.kind === "pitch" &&
      event.result !== null &&
      event.inning === last.inning &&
      event.battingTeam === last.battingTeam,
  );
  return (
    batters.length === 3 &&
    batters.every(
      (event) =>
        event.kind === "pitch" &&
        event.moves.some(({ from, to }) => from === "batter" && to === "out"),
    )
  );
};

/**
 * What the booth takes for three in order at each break, listening from this event on. The break
 * is talked about after any changes for the next half.
 */
const breaksFrom = (events: PlayEvent[], start: number) => {
  const memory = createMemory();
  const breaks: { said: boolean; was: boolean }[] = [];
  let last: PlayEvent | null = null;
  for (const event of events.slice(start)) {
    if (last && event.kind === "pitch") {
      const pitching = (1 - last.battingTeam) as 0 | 1;
      breaks.push({ said: memory.inOrder(pitching), was: wentInOrder(events, last) });
      last = null;
    }
    memory.watched(event);
    if (event.kind === "pitch" && event.endsHalf) last = event;
  }
  return breaks;
};

describe("three up, three down", () => {
  const games = Array.from({ length: 10 }, (_, i) => playGame(i + 1, makeNamedMatchup(i + 1)));

  it("is noticed every time, also when a new pitcher comes in before the break", () => {
    const breaks = games.flatMap(({ events }) => breaksFrom(events, 0));
    expect(breaks.filter(({ was }) => was).length).toBeGreaterThan(30);
    expect(breaks.filter(({ said, was }) => said !== was)).toEqual([]);
  });

  it("is never claimed for a half that a loaded save starts in the middle of", () => {
    const first = games.flatMap(({ events }) =>
      events.flatMap((_, start) => (start % 3 ? [] : breaksFrom(events, start).slice(0, 1))),
    );
    expect(first.some(({ said }) => said)).toBe(true);
    expect(first.filter(({ said, was }) => said && !was)).toEqual([]);
  });
});
