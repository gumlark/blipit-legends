/** Whole games with the recordings that ship: who is named, and who leads. */
import { repositoryPath } from "@blipit/testing/paths";
import { LAST_NAMES } from "@feat/customTeams/generation/nameConstants";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { airTimedGame, makeNamedMatchup } from "../testing/transcript";
import type { ClipLibrary } from "./library";
import { createClipLibrary } from "./library";
import { NAMES_TO_RECORD } from "./namesToRecord";

const FOLDER = `${repositoryPath("public/broadcast/booth")}/`;

let library: ClipLibrary;
beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response(readFileSync(`${FOLDER}manifest.json`)));
  library = createClipLibrary("/");
  await library.ready();
});
afterAll(() => void vi.unstubAllGlobals());

const walts = <T extends { speaker: string }>(lines: T[]) =>
  lines.filter((line) => line.speaker === "play_by_play");

const RECORDED_NAMES = LAST_NAMES.filter((name) => !NAMES_TO_RECORD.includes(name));

it("names a hitter it knows in a good part of the hits, walks and outs", () => {
  const beats = [4, 5, 6, 7, 8, 9].flatMap((seed) => {
    const initial = makeNamedMatchup(seed);
    const known = (id: string) =>
      initial.playerOverrides.some((team) =>
        RECORDED_NAMES.some((name) => team?.[id]?.nickname?.endsWith(` ${name}`)),
      );
    return airTimedGame(playGame(seed, initial).events, initial, { library }).filter(
      ({ event }) => event.kind === "pitch" && known(event.batterId),
    );
  });
  const share = (results: RegExp) => {
    const calls = beats.filter(
      ({ beat, event, lines }) =>
        beat === "result" &&
        event.kind === "pitch" &&
        results.test(event.result ?? "") &&
        walts(lines).length > 0,
    );
    const named = calls.filter(({ lines }) =>
      walts(lines).some(({ text }) => RECORDED_NAMES.some((name) => text.includes(name))),
    );
    return named.length / calls.length;
  };
  // Without the calls by name these are about 0.2 and 0.05.
  expect(share(/^(single|walk)$/)).toBeGreaterThan(0.22);
  expect(share(/^strikeout$/)).toBeGreaterThan(0.15);
  expect(share(/^(homerun|double)$/)).toBeGreaterThan(0.25);
  expect(share(/^(ground|fly|pop)_out$/)).toBeGreaterThan(0.1);
});

it("says who comes to bat when nobody has recorded his name, at every position", () => {
  // Every name that the game gives is recorded, but players can type in any other.
  const name = "Zimbrowski";
  expect(library.find("play_by_play", `Here's ${name}.`)).toBeNull();
  for (const style of ["television", "radio"] as const) {
    const visits = [1, 2, 3, 4].flatMap((seed) => {
      const matchup = makeNamedMatchup(seed);
      const renamed = matchup.playerOverrides.map((team) =>
        Object.fromEntries(
          Object.entries(team).map(([id, player]) => [
            id,
            { ...player, nickname: player.nickname?.replace(/\S+$/, name) },
          ]),
        ),
      );
      const initial = { ...matchup, playerOverrides: renamed as typeof matchup.playerOverrides };
      const announced = new Set<string>();
      return airTimedGame(playGame(seed, initial).events, initial, { style, library }).flatMap(
        ({ beat, event, lines }) => {
          const { before, after } = event;
          // A pinch-hitter has been announced by then, without a position.
          if (event.kind === "pinch_hitter")
            announced.add(after.lineupOrder[after.atBat][after.batterIndex[after.atBat]]);
          if (beat !== "matchup") return [];
          const id = before.lineupOrder[before.atBat][before.batterIndex[before.atBat]];
          if (announced.has(id)) return [];
          const text = walts(lines).map((line) => line.text);
          const position = before.playerOverrides[before.atBat][id]?.position ?? "";
          return [{ position, text: text.join(" ") }];
        },
      );
    });
    expect(visits.filter(({ text }) => text.includes(name))).toEqual([]);
    const POSITION = /fielder|baseman|shortstop|catcher|designated hitter/;
    for (const position of ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"]) {
      const his = visits.filter((visit) => visit.position === position);
      expect(his.length, position).toBeGreaterThan(5);
      const told = his.filter(({ text }) => POSITION.test(text)).length / his.length;
      expect(told, `${style}, ${position}`).toBeGreaterThan(0.65);
    }
    const silent = visits.filter(({ text }) => !text).length;
    expect(silent / visits.length, style).toBeLessThan(0.05);
  }
});

describe("at the breaks", () => {
  const breaksWith = (clips: ClipLibrary) =>
    [3, 4, 5, 6].flatMap((seed) => {
      const initial = makeNamedMatchup(seed);
      const { events } = playGame(seed, initial);
      return airTimedGame(events, initial, { library: clips }).filter(
        ({ beat, lines }) => beat === "half_break" && walts(lines).length > 0,
      );
    });
  /** With somebody ahead, only told that the inning is over. */
  const nameless = (breaks: ReturnType<typeof breaksWith>) =>
    breaks.filter(({ event, lines }) => {
      const [away, home] = event.before.score;
      return (
        away !== home &&
        lines.some(({ text }) => /And that's the (middle|end) of the \w+\.$/.test(text))
      );
    });
  const scores = (breaks: ReturnType<typeof breaksWith>) =>
    nameless(breaks).map(({ event }) => event.before.score);

  it("tells who leads and who is next", () => {
    const breaks = breaksWith(library);
    expect(breaks.length).toBeGreaterThan(30);
    const texts = breaks.map(({ lines }) => lines.map(({ text }) => text).join(" "));
    expect(texts.filter((text) => /coming to bat|is next|Here/.test(text)).length).toBeGreaterThan(
      10,
    );
    expect(scores(breaks)).toEqual([]);
  });

  it("tells who leads when the score is not recorded", () => {
    const SCORE = /\b[a-z-]+ to (nothing|[a-z-]+)\.$/i;
    const breaks = breaksWith({
      ...library,
      find: (by, text) => (SCORE.test(text) ? null : library.find(by, text)),
    });
    const leaders = breaks.filter(({ lines }) => lines.some(({ text }) => /lead it\.$/.test(text)));
    expect(leaders.length).toBeGreaterThan(5);
    expect(scores(breaks)).toEqual([]);
  });
});
