import type { PitchEvent, PlayEvent, SubstitutionEvent } from "@feat/gameplay/context/playEvents";
import { expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "../timeline/buildScript";
import type { Stage } from "../timeline/stage";
import { stageAfter } from "../timeline/stage";
import { byBreak, inEach, PACES, roundTheBreaks, shareOf } from "./comingAndGoing.testHelper";

vi.setConfig({ testTimeout: 60_000 });

/** The next hitter is replaced before the first pitch of every other half inning. */
const withPinchHitters = (events: PlayEvent[]): PlayEvent[] =>
  events.flatMap((event, i): PlayEvent[] => {
    const { before, battingTeam: team } = event;
    if (events[i - 1]?.battingTeam === team || event.inning % 2 || event.kind !== "pitch")
      return [event];
    const slot = before.batterIndex[team];
    const outId = before.lineupOrder[team][slot];
    const inId = before.rosterBench[team][0];
    if (!inId || !outId) return [event];
    const lineupOrder = before.lineupOrder.map((order, side) =>
      side === team ? order.map((id, n) => (n === slot ? inId : id)) : order,
    ) as typeof before.lineupOrder;
    const change: SubstitutionEvent = {
      kind: "pinch_hitter",
      seq: event.seq - 0.5,
      before,
      after: { ...before, lineupOrder },
      inning: event.inning,
      battingTeam: team,
      team,
      inId,
      outId,
    } as SubstitutionEvent;
    // The game goes on with the first hitter, so only what comes before the next pitch is judged.
    return [change, { ...event, before: { ...before, lineupOrder } }];
  });

/** The break in the middle of the seventh, when the grounds crew does most, if there is time. */
const isStretch = (events: PlayEvent[]): boolean =>
  [0, 1].every((team) => events.some((e) => e.inning === 7 && e.battingTeam === team));

/** Reported: between innings players vanish or pop up, and then walk on or off the field. */
it.each(PACES)(
  "nobody vanishes, pops up or jumps between innings, from a seat, %s",
  async (pacing) => {
    const all = byBreak(roundTheBreaks(playGame(42).events));
    const breaks = shareOf(pacing, all);
    expect(breaks.length).toBeGreaterThan(4);
    const stretch = all.filter(isStretch);
    expect(stretch).toHaveLength(1);
    if (pacing === "realistic" && !breaks.includes(stretch[0])) breaks.push(stretch[0]);
    expect(await inEach(breaks, { pacing, fromStands: true })).toEqual([]);
  },
);

it.each(PACES)(
  "nor when the game waits, or a hitter is replaced before a half inning, %s",
  async (pacing) => {
    const all = byBreak(withPinchHitters(roundTheBreaks(playGame(7).events)));
    const replaced = all.filter((one) => one.some(({ kind }) => kind === "pinch_hitter"));
    const breaks = shareOf(pacing, replaced);
    expect(breaks.length).toBeGreaterThan(1);
    // And one in which the game waits for no reason that shows.
    const others = all.filter((one) => !replaced.includes(one));
    breaks.push(shareOf(pacing, others)[1]);
    expect(await inEach(breaks, { pacing, fromStands: true, waits: 9 })).toEqual([]);
  },
);

/** A game that goes to extra innings and ends with a run for the home team. */
const walkOff = (seed: number): PlayEvent[] => {
  for (let game = seed; ; game += 1) {
    const { events } = playGame(game);
    const last = events[events.length - 1];
    if (last.inning > 9 && last.battingTeam === 1 && last.after.score[1] > last.after.score[0])
      return events;
  }
};

/** Found in extra innings: teammates popped up in the dugout to celebrate, and losers vanished in it. */
it.each(PACES)("nor in extra innings and a walk-off, from a seat, %s", async (pacing) => {
  const events = walkOff(52);
  const late = byBreak(roundTheBreaks(events.filter(({ inning }) => inning >= 9)));
  const stretches = [...shareOf(pacing, late), events.slice(-3)];
  expect(await inEach(stretches, { pacing, fromStands: true })).toEqual([]);
});

/** Found in review: an intentional walk took the coaches along, and a whole break followed it. */
it.each(PACES)("an intentional walk is not the end of a half inning, %s", (pacing) => {
  const { events } = playGame(42);
  const walk = events.find(
    (event, i) =>
      event.kind === "pitch" && event.result === "walk" && events[i + 1]?.kind === "pitch",
  ) as PitchEvent;
  const next = events[events.indexOf(walk) + 1];
  const film = (event: PlayEvent, stage: Stage | null) => buildPlayScript(event, { stage, pacing });
  const start = stageAfter(film(events[events.indexOf(walk) - 1], null));
  const given = film({ ...walk, outcome: "intentional_walk" }, start);
  expect(given.actors.filter(({ role }) => role.startsWith("coach_"))).toHaveLength(2);
  const after = film(next, stageAfter(given));
  const usual = film(next, stageAfter(film(walk, start)));
  expect(after.cues.some((c) => c.kind === "booth" && c.beat === "half_break")).toBe(false);
  expect(after.revealAt).toBeLessThan(usual.revealAt + 4);
});
