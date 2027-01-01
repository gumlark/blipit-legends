import type { PitcherLogEntry } from "@feat/gameplay/context/index";
import { createPitcherLogEntry } from "@feat/gameplay/context/pitcherLog";
import { describe, expect, it } from "vitest";

import { makeState } from "@test/testHelpers";

import { handPlays, handState } from "../testing/handPlays.testHelper";
import {
  battingLine,
  battingStat,
  finalInning,
  inningsPitched,
  ordinal,
  playerName,
  shortName,
} from "./gameFacts";
import { playerOfTheGame } from "./playerOfTheGame";
import { inkOn } from "./teamInk";

describe("names", () => {
  it.each([
    ["Marcus Okafor", "Okafor"],
    ["Rafael Ortiz Jr.", "Ortiz Jr."],
    ["Al III", "III"],
    ["Ichika", "Ichika"],
    ["  Jo  van  Dyk ", "Dyk"],
  ])("shortens %s to %s", (full, short) => expect(shortName(full)).toBe(short));

  it("prefers the custom name, then the generated roster, then the id", () => {
    const state = handState();
    const [id] = state.lineupOrder[0];
    expect(playerName(state, 0, id)).toBe("Catcher");
    const named = { ...state, playerOverrides: [{ [id]: { nickname: " Eli Rivera " } }, {}] };
    expect(playerName(named as typeof state, 0, id)).toBe("Eli Rivera");
    expect(playerName(state, 0, "pl_unknown_player")).toBe("pl_unkno");
    expect(playerName(state, 0, null)).toBe("Runner");
  });
});

describe("numbers", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [9, "9th"],
    [11, "11th"],
    [12, "12th"],
    [13, "13th"],
    [21, "21st"],
  ])("writes %i as %s", (n, text) => expect(ordinal(n)).toBe(text));

  it("counts innings pitched in thirds", () => {
    expect([0, 1, 3, 20].map(inningsPitched)).toEqual(["0.0", "0.1", "1.0", "6.2"]);
  });

  it("has no batting line before a completed plate appearance", () => {
    expect(battingLine(battingStat(handState(), 0, "nobody"))).toBeNull();
  });

  it("labels a game that ended on the last out with the inning it ended in", () => {
    expect(finalInning(makeState({ inning: 10, atBat: 0, gameOver: true }))).toBe(9);
    expect(finalInning(makeState({ inning: 9, atBat: 1, gameOver: true }))).toBe(9);
    expect(finalInning(makeState({ inning: 10, atBat: 0 }))).toBe(10);
  });
});

describe("playerOfTheGame", () => {
  it("names someone on the winning side with a real line", () => {
    const out = { result: "strikeout" } as const;
    const plays = handPlays(
      handState({ inning: 9, score: [0, 2] }),
      // Nobody has a better day than the loser with the grand slam.
      ...([{ result: "walk" }, { result: "walk" }, { result: "walk" }] as const),
      ...([{ result: "homerun" }, out, out, out] as const),
      ...([{ result: "double" }, { result: "single" }, { result: "double" }] as const),
      { result: "homerun" },
    );
    const { after: final } = plays.at(-1)!;
    expect(final).toMatchObject({ score: [4, 6], gameOver: true });
    const winner = final.lineupOrder[1][3];
    expect(playerOfTheGame(final)).toEqual({
      name: playerName(final, 1, winner),
      line: "1-for-1, HR, 3 RBI",
    });
  });

  it("may be a pitcher who has come out of the game", () => {
    const over = handState({ inning: 9, atBat: 1, score: [1, 0], gameOver: true });
    const [starter, closer] = over.rosterPitchers[0];
    const line = (pitcherId: string, outsPitched: number, strikeoutsRecorded: number) => ({
      ...createPitcherLogEntry(0, pitcherId, over),
      ...{ battersFaced: outsPitched, outsPitched, strikeoutsRecorded },
    });
    const final = {
      ...over,
      activePitcherIdx: [1, 0] as [number, number],
      substitutedOut: [[starter], []] as [string[], string[]],
      pitcherGameLog: [[line(starter, 24, 9), line(closer, 3, 1)], []] as [
        PitcherLogEntry[],
        PitcherLogEntry[],
      ],
    };
    expect(playerOfTheGame(final)).toEqual({
      name: playerName(final, 0, starter),
      line: "8.0 IP, 0 H, 0 R, 9 K",
    });
  });

  it("waits for the game to end", () => {
    expect(playerOfTheGame(makeState({ score: [3, 1] }))).toBeNull();
  });
});

describe("inkOn", () => {
  const luminance = (hex: string) =>
    [1, 3, 5]
      .map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

  it("keeps team text at 4.5:1 on any team color", () => {
    for (let i = 0; i < 4096; i += 5) {
      const color = `#${[...i.toString(16).padStart(3, "0")].map((c) => c + c).join("")}`;
      const [a, b] = [luminance(color), luminance(inkOn(color))].sort((x, y) => y - x);
      expect((a + 0.05) / (b + 0.05), color).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("accepts short hex and falls back to white for anything else", () => {
    expect(inkOn("#fff")).toBe("#000000");
    expect(inkOn("rebeccapurple")).toBe("#ffffff");
  });
});
