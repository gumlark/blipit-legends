import type { PlayEvent } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import type { Highlight } from "./bestPlays";
import { joinsPartway, pickHighlights, rememberPlays } from "./bestPlays";
import { describeHighlight, scorebugThen } from "./describe";
import { game, pitchersDuel } from "./handPlays.testHelper";

const games = [game(), pitchersDuel()];
/** Fed one play at a time, the way a game arrives. */
const remembered = (events: PlayEvent[]) =>
  events.reduce<readonly Highlight[]>((known, event) => rememberPlays(known, [event]), []);
const leadOf = (score: readonly number[], team: 0 | 1) => score[team] - score[1 - team];

describe("choosing highlights", () => {
  it("offers five to eight plays of every game, in order, ending with the last out or hit", () => {
    for (const events of games) {
      const picked = pickHighlights(remembered(events));
      expect(picked.length).toBeGreaterThanOrEqual(5);
      expect(picked.length).toBeLessThanOrEqual(8);
      expect(picked.map(({ seq }) => seq)).toEqual(
        picked.map(({ seq }) => seq).sort((a, b) => a - b),
      );
      expect(picked[picked.length - 1].endsGame).toBe(true);
      expect(new Set(picked).size).toBe(picked.length);
    }
  });

  it("always has the play that put the winner ahead for good", () => {
    for (const events of games) {
      const { score } = events[events.length - 1].after;
      const winner = score[0] > score[1] ? 0 : 1;
      const decisive = events.findLast(
        ({ before, after }) => leadOf(before.score, winner) <= 0 && leadOf(after.score, winner) > 0,
      );
      expect(pickHighlights(remembered(events))).toContain(decisive);
    }
  });

  it("does not fill up with strikeouts", () => {
    for (const events of games) {
      const strikeouts = pickHighlights(remembered(events)).filter(
        (play) => play.kind === "pitch" && play.result === "strikeout" && !play.endsGame,
      );
      expect(strikeouts.length).toBeLessThanOrEqual(2);
    }
  });

  it("shows no play without a run in place of one that tied the game or took the lead", () => {
    for (const events of games) {
      const plays = remembered(events);
      const picked = pickHighlights(plays);
      const leftOut = plays.filter((play) => {
        const { before, after, battingTeam: team, runs } = play;
        const [was, is] = [leadOf(before.score, team), leadOf(after.score, team)];
        const turning = runs > 0 && ((was < 0 && is >= 0) || (was === 0 && is > 0));
        return turning && !picked.includes(play);
      });
      if (leftOut.length)
        expect(picked.filter(({ runs, endsGame }) => !runs && !endsGame)).toEqual([]);
    }
  });

  it("knows when it missed the start of a game", () => {
    const session = (event: PlayEvent): PlayEvent => {
      const { seq, before, inning, battingTeam } = event;
      return { kind: "session", seq, before, after: before, inning, battingTeam };
    };
    const [first] = games[0];
    const later = games[0][Math.floor(games[0].length / 2)];
    expect(joinsPartway(false, [session(first)])).toBe(false);
    expect(joinsPartway(false, [session(later)])).toBe(true);
    expect(joinsPartway(true, [later])).toBe(true);
    expect(joinsPartway(true, [later, session(first)])).toBe(false);
  });

  it("leaves out errors, walks and grounders that brought nobody home", () => {
    const plain = ["reached_on_error", "walk", "ground_out", "fielders_choice"];
    for (const play of games.flatMap((events) => pickHighlights(remembered(events))))
      if (play.kind === "pitch" && !play.endsGame && plain.includes(play.result ?? ""))
        expect(play.runs).toBeGreaterThan(0);
  });

  it("starts over with a new or restored game and never keeps too many", () => {
    const known = remembered(games[0]);
    expect(known.length).toBeLessThanOrEqual(40);
    const other = game().slice(2);
    const { before, after, inning, battingTeam } = other[0]!;
    const session: PlayEvent = { kind: "session", seq: 900, before, after, inning, battingTeam };
    expect(rememberPlays(known, [session])).toEqual([]);
    expect(rememberPlays(known, [games[0][0], session, ...other])).toEqual(
      rememberPlays([], other),
    );
    expect(pickHighlights([])).toEqual([]);
  });
});

describe("how a play is told", () => {
  it("keeps the score of the moment, before and after the outcome", () => {
    for (const play of games.flatMap((events) => pickHighlights(remembered(events)))) {
      expect(scorebugThen(play, false)).toMatchObject({
        score: play.before.score,
        inning: play.inning,
        half: play.battingTeam,
      });
      expect(scorebugThen(play, true).score).toEqual(play.after.score);
    }
  });

  it("names every play, and only a home win on the last swing is a walk-off", () => {
    for (const play of games.flatMap((events) => pickHighlights(remembered(events)))) {
      const { inning, title, detail } = describeHighlight(play, true);
      expect(inning).toMatch(/^(Top|Bottom) of the \d+(st|nd|rd|th)$/);
      expect(`${title} ${detail}`).not.toMatch(/undefined|null/);
      const walkOff = play.endsGame && play.battingTeam === 1 && play.runs > 0;
      expect(title?.startsWith("Walk-off")).toBe(walkOff);
      const before = describeHighlight(play, false);
      expect(before.title).toBeNull();
      expect(before.detail).toMatch(/ batting$/);
    }
  });
});
