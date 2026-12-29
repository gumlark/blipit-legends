import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { createPitcherLogEntry } from "@feat/gameplay/context/pitcherLog";
import { describe, expect, it } from "vitest";

import type { ClipLibrary } from "../recorded/library";
import { makeNamedMatchup } from "../testing/transcript";
import type { BoothRequest, CommentaryStyle } from "../types";
import { createCommentaryWriter } from "./index";
import { HALF_IN_ORDER, PITCHING_CHANGE_COLOR, SIGN_OFF } from "./phrases/breaks";
import { CREDITS } from "./phrases/commercials";
import { BREAK_THOUGHT } from "./phrases/thoughts";
import { secondsFor } from "./words";

const initial = makeNamedMatchup(4);
const scoreless: State = { ...initial, inning: 5, atBat: 0, score: [0, 0] };
const final: State = { ...initial, inning: 9, score: [4, 3], gameOver: true };
const oneRun = "One run, Walt. You'll be going through that scorebook all night.";
const zeros = "All those zeros. I'd settle for a run on a wild pitch.";
const late = "Tie game, Walt. I'm checking who's left on the bench.";
const quiet = "I loved innings like that. You get to the dugout and your water's still cold.";
const mitt = "First thing I watch is how often the catcher has to move that mitt.";

// A listener with only the listed Jim recordings. No complete exchanges or sponsor reads.
const listen = (style: CommentaryStyle, jim: string[]) => {
  const writer = createCommentaryWriter(undefined, {
    covers: () => true,
    find: (speaker: string, text: string) =>
      (speaker === "color" ? jim.includes(text) : !/Gumlark|Verticopolis/.test(text))
        ? [speaker + "/" + text]
        : null,
  } as ClipLibrary);
  writer.reset(initial);
  return (beat: BoothRequest["beat"], presented: State, available = 25) =>
    writer.write({
      event: { kind: "session", seq: 0, before: initial, after: final, inning: 1, battingTeam: 0 },
      beat,
      presented,
      style,
      significance: 0,
      available,
    });
};

describe.each(["radio", "television"] as const)("%s Jim analysis", (style) => {
  it("keeps the starter preview after both names and off a short clock", () => {
    const say = listen(style, [mitt]);
    const long = say("starters", initial);
    expect(long.map((l) => l.speaker)).toEqual(["play_by_play", "color"]);
    expect(long[1]).toMatchObject({ text: mitt, reply: true });
    expect(say("starters", initial)).toHaveLength(1);
    expect(listen(style, [mitt])("starters", initial, 3)).toEqual([]);
    const onlyNames = listen(style, [mitt])("starters", initial, secondsFor([long[0]]));
    expect(onlyNames).toHaveLength(1);
    expect(onlyNames[0].speaker).toBe("play_by_play");
    expect(listen(style, [])("starters", initial)).toHaveLength(1);
  });

  it("keeps both complete orders and says a lineup thought only once", () => {
    const note = "That first trip through, I'm watching who takes a strike.";
    const say = listen(style, [note]);
    const away = say("lineup_away", initial, 60);
    expect(away.at(-1)).toMatchObject({ speaker: "color", text: note });
    const home = say("lineup_home", initial, 60);
    expect(home.length).toBeGreaterThanOrEqual(3);
    expect(home.every((line) => line.speaker === "play_by_play")).toBe(true);
    expect(say("lineup_home", initial, 2)).toEqual([]);
  });

  it("uses only the score now on air and rests the thought after one break", () => {
    const say = listen(style, [zeros, late]);
    const jim = (state: State) =>
      say("half_break", state)
        .filter((l) => l.speaker === "color")
        .map((l) => l.text);
    expect(jim({ ...scoreless, inning: 4 })).toEqual([]);
    expect(jim({ ...scoreless, inning: 4, atBat: 1 })).toEqual([]);
    expect(jim(scoreless)).toEqual([zeros]);
    expect(jim({ ...scoreless, inning: 6 })).toEqual([]);
    expect(jim({ ...scoreless, inning: 8, score: [3, 2] })).toEqual([]);
    expect(jim({ ...scoreless, inning: 8, score: [3, 3] })).toEqual([late]);
  });

  it("uses a game fact ahead of the farewell and never gives a reliever a start", () => {
    const start = "Give me a start like that and I'll carry the bags.";
    const goodbye = "Save me this seat, Walt.";
    const ace = {
      ...createPitcherLogEntry(0, initial.rosterPitchers[0][0], initial),
      outsPitched: 18,
      runsAllowed: 2,
      strikeoutsRecorded: 5,
    };
    const other = createPitcherLogEntry(0, initial.rosterPitchers[0][1], initial);
    const comment = (pitchers: State["pitcherGameLog"][0]) =>
      listen(style, [start, goodbye])("final", {
        ...final,
        score: [5, 2],
        pitcherGameLog: [pitchers, []],
        officialScore: { winnerId: ace.pitcherId, loserId: "opponent", errors: [0, 0] },
      })
        .filter((line) => line.speaker === "color")
        .map((line) => line.text);
    expect(comment([ace, other])).toEqual([start]);
    expect(comment([other, ace])).toEqual([goodbye]);
  });

  it("leaves Walt the final result and last word, with no extra voice on an older pack", () => {
    const say = (time: number, state = final, clips = [oneRun]) =>
      listen(style, clips)("final", state, time);
    const lines = say(25);
    expect(lines[0].speaker).toBe("play_by_play");
    expect(SIGN_OFF).toContain(lines.at(-1)!.text);
    expect(lines.filter((l) => l.speaker === "color").map((l) => l.text)).toEqual([oneRun]);
    expect(lines.every((line) => line.clips?.length)).toBe(true);
    expect(secondsFor(lines)).toBeLessThan(25);
    expect(say(1)).toEqual([lines[0]]);
    for (const other of [say(25, final, []), say(25, { ...final, score: [5, 3] })]) {
      expect(other.every((line) => line.speaker === "play_by_play")).toBe(true);
    }
  });

  it("gives Jim his last thought before the sponsor when there is time for only one", () => {
    const writer = createCommentaryWriter(undefined, {
      covers: () => true,
      find: (speaker: string, text: string) => [speaker + "/" + text],
    } as ClipLibrary);
    const credits: string[] = Object.values(CREDITS.postgame);
    let [spoke, sponsored] = [0, 0];
    for (let game = 1; game <= 60; game++) {
      const before = makeNamedMatchup(game);
      const presented: State = { ...before, inning: 9, score: [3, 4], gameOver: true };
      const event: PlayEvent = {
        kind: "session",
        seq: 0,
        before,
        after: presented,
        inning: 1,
        battingTeam: 0,
      };
      for (const available of [14, 25]) {
        writer.reset(before);
        const lines = writer.write({
          event,
          beat: "final",
          presented,
          style,
          significance: 0,
          available,
        });
        const jim = lines.findIndex((line) => line.speaker === "color");
        const credit = lines.findIndex((line) => credits.includes(line.text));
        // Long names can leave time for neither, but never for the sponsor alone.
        if (credit >= 0) expect(jim, `game ${game} in ${available} s`).toBeGreaterThan(0);
        if (available === 25) expect(jim).toBeGreaterThan(0);
        else if (jim > 0) spoke++;
        expect(SIGN_OFF).toContain(lines.at(-1)!.text);
        expect(secondsFor(lines)).toBeLessThanOrEqual(available);
        if (credit >= 0) sponsored++;
      }
    }
    expect(spoke).toBeGreaterThan(40);
    expect(sponsored).toBeGreaterThan(0);
  });

  describe("after a half with nobody on in the log", () => {
    /** What is said in the break after a half with this many batters, given Jim's recordings. */
    const heardAfter = (
      batters: number,
      game: number,
      jim: (text: string) => boolean,
      newPitcher = false,
    ) => {
      const start = { ...makeNamedMatchup(4), gameInstanceId: `quick-${game}` };
      const writer = createCommentaryWriter(undefined, {
        covers: () => true,
        find: (speaker: string, text: string) =>
          (speaker === "color" ? jim(text) : !/Gumlark|Verticopolis/.test(text))
            ? [speaker + "/" + text]
            : null,
      } as ClipLibrary);
      writer.reset(start);
      const next: State = { ...start, inning: 1, atBat: 1 };
      const base = { before: start, after: start, inning: 1, battingTeam: 0 as const };
      const say = (event: object, beat: BoothRequest["beat"], presented: State) =>
        writer.write({
          event: { ...base, ...event } as PlayEvent,
          beat,
          presented,
          style,
          significance: 0,
          available: beat === "half_break" ? 40 : 6,
        });
      say({ kind: "session", seq: 0 }, "welcome", start);
      let last = {};
      for (let batter = 1; batter <= batters; batter++) {
        // The first of four reaches on an error, which leaves no trace in the play log.
        const to = batter === 1 && batters === 4 ? 0 : "out";
        last = {
          kind: "pitch",
          seq: batter,
          batterId: start.lineupOrder[0][batter - 1],
          pitcherId: start.rosterPitchers[1][0],
          result: to === "out" ? "ground_out" : "reached_on_error",
          moves: [{ from: "batter", to, playerId: start.lineupOrder[0][batter - 1] }],
          runs: 0,
          endsHalf: batter === batters,
        };
        say(last, "result", batter === batters ? next : start);
      }
      // Announced before the break is talked about, and already part of the next half.
      if (newPitcher)
        say(
          {
            ...{ kind: "pitching_change", seq: batters + 1, inning: 1, battingTeam: 1, team: 0 },
            ...{ outId: start.rosterPitchers[0][0], inId: start.rosterPitchers[0][1] },
            ...{ before: next, after: next },
          },
          "result",
          next,
        );
      return say(last, "half_break", next).map((line) => line.text);
    };
    const games = Array.from({ length: 90 }, (_, i) => i);

    it("enjoys a quick inning in about a third of games, and only with three batters", () => {
      const remarks = (batters: number) =>
        games.filter((game) => heardAfter(batters, game, (text) => text === quiet).includes(quiet))
          .length;
      const heard = remarks(3);
      expect(heard).toBeGreaterThan(8);
      expect(heard).toBeLessThan(45);
      expect(remarks(4)).toBe(0);
    });

    it("says that they went in order only when they did, not after an error", () => {
      const inOrder = [
        ...HALF_IN_ORDER.map((line) => line.replace(/\{.*?\}/g, "").trim()),
        ...BREAK_THOUGHT.inOrder,
        "Three up, three down",
        "When they go in order",
      ];
      const claims = (batters: number, newPitcher = false) =>
        games
          .flatMap((game) => heardAfter(batters, game, () => true, newPitcher))
          .filter((text) => inOrder.some((words) => text.includes(words.replace(/\.$/, ""))));
      expect(claims(3).length).toBeGreaterThan(30);
      expect(claims(4)).toEqual([]);
      expect(claims(3, true).length).toBeGreaterThan(30);
      expect(claims(4, true)).toEqual([]);
    });
  });

  it("speaks of the catcher's mitt with a pitcher, never after a batting order", () => {
    const say = listen(style, [mitt]);
    for (const beat of ["lineup_away", "lineup_home"] as const)
      expect(say(beat, initial, 60).every((line) => line.speaker === "play_by_play")).toBe(true);
    expect(PITCHING_CHANGE_COLOR).toContain(mitt);
  });
});
