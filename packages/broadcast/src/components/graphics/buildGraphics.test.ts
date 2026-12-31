import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { createPitcherLogEntry } from "@feat/gameplay/context/pitcherLog";
import type { PitchRecord } from "@feat/gameplay/context/pitchLocation";
import { describe, expect, it } from "vitest";

import type { HandPitch } from "../../testing/handPlays.testHelper";
import {
  handChange,
  handPickoff,
  handPitch,
  handPlays,
  handState,
  move,
  withRunners,
} from "../../testing/handPlays.testHelper";
import { currentBatterId, playerName, shortName } from "../gameFacts";
import { EMPTY_HISTORY, extendHistory, lastResult } from "./atBatHistory";
import { lineupNames } from "./breakGraphics";
import { buildGraphics, careerGraphic } from "./buildGraphics";
import { nextProgram, programGraphics } from "./program";

const start = handState();
const build = (event: PlayEvent) => buildGraphics(event, EMPTY_HISTORY);
const out = { result: "strikeout" } as const;
/** One run on three hits, then two on two: the visitors' half and the home side's. */
const firstInning = handPlays(
  start,
  ...([{ result: "homerun" }, { result: "single" }, { result: "double" }, out, out, out] as const),
  ...([{ result: "walk" }, { result: "single" }, { result: "triple" }, out, out, out] as const),
);
const [middle, end] = [firstInning[5], firstInning[11]];
/** Once through the order and on to the first hitter again. */
const around = handPlays(start, ...Array<HandPitch>(11).fill({ result: "single" }));

describe("buildGraphics", () => {
  it("announces home runs with the right number of runs", () => {
    const titles = [[], [0], [0, 1], [0, 1, 2]].map((on) => {
      const before = withRunners(start, [on.includes(0), on.includes(1), on.includes(2)]);
      const [card] = build(handPitch({ before, result: "homerun" }));
      expect(card.kind).toBe("homerun");
      return card.title;
    });
    expect(titles).toEqual(["Solo home run", "2-run home run", "3-run home run", "Grand slam"]);
  });

  it("credits a strikeout to the defense and shows the pitcher first", () => {
    const entry = createPitcherLogEntry(1, start.rosterPitchers[1][0], start);
    const line = { ...entry, battersFaced: 10, outsPitched: 7, strikeoutsRecorded: 4 };
    const before = { ...start, pitcherGameLog: [[], [line]] as State["pitcherGameLog"] };
    const [graphic] = build(handPitch({ before, ...out }));
    expect(graphic).toMatchObject({ title: "Strikeout", team: 1 });
    expect(graphic.people[0]).toMatchObject({
      role: "Pitching",
      line: "2.1 IP, 0 H, 0 R, 4 K",
    });
  });

  it("names a pitch, unless the score box has it with its speed", () => {
    const plain = handPitch({ pitchType: "slider" });
    expect(build(plain)[0]).toMatchObject({ kind: "pitch", detail: "Slider" });
    const reading = { pitch: "slider", milesPerHour: 86 } as const;
    const after = { ...plain.after, atBatPitches: [{ reading } as PitchRecord] };
    expect(build({ ...plain, after })[0]).toMatchObject({ kind: "pitch", detail: null });
  });

  it("shows the line score of the finished half, and nothing not yet played", () => {
    const later = Array(8).fill(null);
    const board = (event: PlayEvent) => build(event).find((g) => g.kind === "inning")!;
    expect(board(middle)).toMatchObject({
      title: "Middle of the 1st",
      detail: "Middle of the 1st. Harbor Kites: 1 R, 3 H, 2 left on base",
      board: {
        type: "innings",
        runs: [
          [1, ...later],
          [null, ...later],
        ],
        totals: [
          { runs: 1, hits: 3 },
          { runs: 0, hits: 0 },
        ],
      },
    });
    // The walk is no hit.
    expect(board(end)).toMatchObject({
      title: "End of the 1st",
      detail: "End of the 1st. Mesa Foxes: 2 R, 2 H, 1 left on base",
      board: {
        type: "innings",
        runs: [
          [1, ...later],
          [2, ...later],
        ],
        totals: [
          { runs: 1, hits: 3 },
          { runs: 2, hits: 2 },
        ],
      },
    });
    // A half without a run is a nought, and the hits before it aren't of this inning.
    const [, , next] = handPlays(end.after, out, out, out);
    expect(board(next)).toMatchObject({
      detail: "Middle of the 2nd. Harbor Kites: 0 R, 0 H, 0 left on base",
      board: {
        runs: [
          [1, 0, ...later.slice(1)],
          [2, null, ...later.slice(1)],
        ],
        totals: [
          { runs: 1, hits: 3 },
          { runs: 2, hits: 2 },
        ],
      },
    });
  });

  it("keeps the latest nine innings of a long game", () => {
    const late = handPitch({ before: handState({ inning: 12, outs: 2 }), ...out });
    const board = build(late).find((g) => g.kind === "inning")!.board;
    expect(board).toMatchObject({ when: "Mid 12", innings: [4, 5, 6, 7, 8, 9, 10, 11, 12] });
    expect(board?.type === "innings" && board.runs[1][8]).toBeNull();
  });

  it("names the three hitters who really come up next", () => {
    const before = handState({ outs: 2, batterIndex: [4, 7] });
    const { board } = build(handPitch({ before, ...out })).find((g) => g.kind === "due")!;
    expect(board).toMatchObject({
      type: "due",
      players: [
        { lead: "RF", name: "R. Fielder" },
        { lead: "DH", name: "Hitter" },
        { lead: "C", name: "Catcher" },
      ],
    });
  });

  it("leaves a finished game to the final card", () => {
    const before = handState({ inning: 9, atBat: 1, outs: 2, score: [3, 1] });
    expect(build(handPitch({ before, ...out })).map((g) => g.kind)).toEqual(["play"]);
  });

  it("shows career numbers on a hitter's first trip only", () => {
    const batters = Object.fromEntries(
      start.lineupOrder.flat().map((id) => [id, "Career .284, 12 HR, 31 RBI"]),
    );
    const book = { batters, pitchers: {} };
    const introduced = (event: PlayEvent) =>
      buildGraphics(event, EMPTY_HISTORY, book).find((g) => g.kind !== "play")!.kind;
    expect(around.map(introduced)).toEqual([
      ...Array(8).fill("career"),
      ...Array(3).fill("matchup"),
    ]);
    // A hit batter is in none of the lists that make up his line.
    const { after } = around[0];
    const counted = { [currentBatterId(after)]: 1 };
    const back = { ...after, batterPlateAppearances: [counted, {}] as [typeof counted, object] };
    expect(careerGraphic(after, book)).not.toBeNull();
    expect(careerGraphic(back as State, book)).toBeNull();
  });

  it("introduces the next batter after each plate appearance within a half", () => {
    const introduces = (event: PlayEvent) => build(event).some((g) => g.kind === "matchup");
    expect(introduces(handPitch({ outcome: "ball" }))).toBe(false);
    expect(firstInning.map(introduces)).toEqual(
      [middle, end].flatMap(() => [true, true, true, true, true, false]),
    );
    const before = handState({ inning: 9, atBat: 1 });
    expect(introduces(handPitch({ before, result: "homerun" }))).toBe(false);
  });

  it("names both players in a pitching change", () => {
    const [graphic] = build(handChange(start, "pitching_change"));
    expect(graphic).toMatchObject({
      kind: "roster",
      title: "Pitching change",
      detail: "Replaces Starting Pitcher",
    });
    expect(graphic.people[0].role).toBe("Now pitching");
  });

  it("gives a new pitcher career numbers until there is a line from today", () => {
    const change = handChange(start, "pitching_change");
    const book = { batters: {}, pitchers: { [change.inId]: "Career 3.21 ERA" } };
    expect(buildGraphics(change, EMPTY_HISTORY, book)[0].people[0].line).toBe("Career 3.21 ERA");
  });

  it("knows who has batted in saves from before plate appearances were counted", () => {
    const { after } = around[8];
    const id = currentBatterId(after);
    const careers = { batters: { [id]: "Career .284, 12 HR, 31 RBI" }, pitchers: {} };
    expect(after.batterPlateAppearances).toEqual([{}, {}]);
    expect(careerGraphic(after, careers)).toBeNull();
  });

  it("tells apart hitters who share a surname, and even an initial", () => {
    const ids = start.lineupOrder[0];
    const names = ["Rafael Young", "Roberto Young", "Ana Reyes", "Luis Reyes", "Gus Hale"];
    const overrides = Object.fromEntries(names.map((nickname, i) => [ids[i], { nickname }]));
    const state = { ...start, playerOverrides: [overrides, {}] as typeof start.playerOverrides };
    expect(lineupNames(state, 0).slice(0, 5)).toEqual([
      "Ra. Young",
      "Ro. Young",
      "A. Reyes",
      "L. Reyes",
      "Hale",
    ]);
  });

  it("goes back to the break after a manager's move, with the new player due up", () => {
    const { after } = middle;
    const team = after.atBat;
    const move = handChange(after, "pinch_hitter");
    const { inId } = move;
    const atBreak = nextProgram({ revealed: null, play: null }, middle);
    const program = nextProgram(atBreak, move);
    expect(program).toEqual({ revealed: move, play: middle });
    const careers = { batters: { [inId]: "Career .284, 12 HR, 31 RBI" }, pitchers: {} };
    const graphics = programGraphics(program, { state: after, history: EMPTY_HISTORY, careers });
    expect(graphics.map((g) => g.kind)).toEqual(["roster", "inning", "due", "career"]);
    // Same ids, so what was already seen before the move is not shown again.
    expect(graphics.slice(1, 3).map((g) => g.id)).toEqual(
      build(middle)
        .filter((g) => g.board)
        .map((g) => g.id),
    );
    const due = graphics[2].board;
    expect(due?.type === "due" && due.players[0].name).toContain(
      shortName(playerName(move.after, team, inId)),
    );
  });
});

it("introduces a pinch runner as a runner, and says for whom and where", () => {
  const before = start;
  const [outId] = before.lineupOrder[0];
  const [inId] = before.rosterBench[0];
  const [card, ...rest] = build({
    kind: "pinch_runner",
    seq: 7,
    inning: 1,
    battingTeam: 0,
    team: 0,
    base: 1,
    inId,
    outId,
    before,
    after: before,
  });
  expect(card).toMatchObject({
    kind: "roster",
    title: "Pinch runner",
    detail: `For ${playerName(before, 0, outId)} at second`,
    people: [{ role: "Now running", name: playerName(before, 0, inId) }],
  });
  expect(rest).toEqual([]);
});

describe("at-bat history", () => {
  const history = extendHistory(EMPTY_HISTORY, around);
  const [first] = around;
  const repeat = around[9];

  it("never reveals a result the audience has not seen", () => {
    const { batterId } = handPitch({ before: first.before });
    expect(lastResult(history, batterId, first.seq - 1)).toBeUndefined();
    expect(lastResult(history, batterId, first.seq)).toBe("Single");
    expect(currentBatterId(repeat.before)).toBe(batterId);
    expect(lastResult(history, batterId, repeat.seq - 1)).toBe("Single");
  });

  it("is the same however the events arrive", () => {
    const stepwise = around.reduce(
      (known, _, i) => extendHistory(known, around.slice(Math.max(0, i - 3), i + 1)),
      EMPTY_HISTORY,
    );
    expect(stepwise).toEqual(history);
    expect(history.atBats).toHaveLength(around.length);
    expect(extendHistory(history, around)).toBe(history);
  });

  it("forgets everything when events were missed", () => {
    const early = extendHistory(EMPTY_HISTORY, around.slice(0, 4));
    const late = extendHistory(early, around.slice(7, 8));
    expect(late.atBats.map(({ seq }) => seq)).toEqual([around[7].seq]);
  });
});

describe("pickoff graphics", () => {
  const on = (first: boolean, third: boolean, outs = 0) =>
    withRunners(handState({ outs }), [first, false, third]);
  const [atFirst, atThird, corners] = [on(true, false), on(false, true), on(true, true)];
  // The first of them hits ninth, the other seventh.
  it.each([
    ["Back safely at third", "Center Fielder", handPickoff(atThird, { from: 2 })],
    ["Back safely at first", "Designated Hitter", handPickoff(atFirst)],
    [
      "Picked off at first",
      "Designated Hitter",
      handPickoff(atFirst, { pickoff: { result: "out" } }),
    ],
    [
      "Wild throw",
      "Designated Hitter takes second",
      handPickoff(atFirst, { pickoff: { result: "advance", miss: "throw" } }),
    ],
    [
      "Disengagement violation",
      "Each runner advances · 1 run scores",
      handPickoff(corners, {
        pickoff: { result: "excessDisengagement" },
        moves: [move(corners, 2, "home"), move(corners, 0, 1)],
      }),
    ],
    [
      "Wild throw",
      "Center Fielder scores",
      handPickoff(atThird, { from: 2, pickoff: { result: "advance", miss: "throw" } }),
    ],
  ])("reports the actual ruling: %s, %s", (title, detail, event) => {
    const team = event.pickoff.result === "out" ? 1 : 0;
    expect(build(event)).toMatchObject([
      { id: `${event.seq}-pickoff`, kind: "play", team, title, detail },
    ]);
  });
  it("finishes the play before the break, except after the game ends", () => {
    const event = handPickoff(on(true, false, 2), { pickoff: { result: "out" } });

    expect(build(event).map((g) => g.kind)).toEqual(["play", "inning", "due"]);
    const state = event.after;
    const program = nextProgram(
      { play: event, revealed: event },
      {
        kind: "defensive_shift",
        seq: event.seq + 1,
        inning: state.inning,
        battingTeam: state.atBat,
        team: state.atBat === 1 ? 0 : 1,
        before: state,
        after: state,
        on: false,
      },
    );
    const cards = programGraphics(program, {
      state,
      history: EMPTY_HISTORY,
      careers: { batters: {}, pitchers: {} },
    });
    expect(cards.map((g) => g.kind)).toEqual(["roster", "inning", "due"]);
    expect(
      build({ ...event, endsGame: true, after: { ...event.after, gameOver: true } }).map(
        (g) => g.kind,
      ),
    ).toEqual(["play"]);
  });
});
