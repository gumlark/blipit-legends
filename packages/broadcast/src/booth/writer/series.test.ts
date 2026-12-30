import type { State } from "@feat/gameplay/context/index";
import type { SeriesPlace } from "@feat/gameplay/context/seriesPlace";
import { beforeAll, describe, expect, it } from "vitest";

import type { PlayedGame } from "@test/helpers/broadcast";
import { playGame } from "@test/helpers/broadcast";

import type { SpokenBeat } from "../testing/transcript";
import { makeNamedMatchup, narrate } from "../testing/transcript";
import { BANTER } from "./banter/index";
import * as SERIES from "./phrases/series";

interface Played {
  initial: State;
  game: PlayedGame;
  winner: 0 | 1;
}
let games: Played[] = [];
beforeAll(() => {
  games = [1, 2, 3, 5, 6, 7, 9, 10].map((seed) => {
    const initial = makeNamedMatchup(seed);
    const game = playGame(seed, initial);
    const [away, home] = game.events[game.events.length - 1].after.score;
    return { initial, game, winner: away > home ? 0 : 1 };
  });
});

const place = (part: Partial<SeriesPlace> = {}): SeriesPlace => ({
  round: "semifinal",
  number: 1,
  bestOf: 3,
  wins: [0, 0],
  ...part,
});
/** One win short, for the side that goes on to win this game. */
const closing = (winner: 0 | 1, part: Partial<SeriesPlace> = {}) =>
  place({ number: 2, wins: winner === 0 ? [1, 0] : [0, 1], ...part });
const hear = ({ game, initial }: Played, series?: SeriesPlace, pace = 1) =>
  narrate(game.events, initial, { series, pace });
const said = (beats: SpokenBeat[], beat?: SpokenBeat["beat"]) =>
  beats.filter((b) => !beat || b.beat === beat).flatMap((b) => b.lines.map((l) => l.text));

const PLAYOFF_TALK = new Set(
  BANTER.filter((e) => ["playoffs", "the_final", "last_game"].includes(e.when)).flatMap((e) =>
    e.lines.map((l) => l.text),
  ),
);
const talkOf = (when: string) => BANTER.filter((e) => e.when === when).map((e) => e.lines[0].text);
const texts = (bank: object): string[] =>
  Object.values(bank).flatMap((v) => (typeof v === "string" ? [v] : texts(v as object)));

describe("the playoffs on the air", () => {
  it("an ordinary game never sounds like the playoffs", () => {
    const special = new Set([...PLAYOFF_TALK, ...texts(SERIES)]);
    for (const played of games)
      expect(said(hear(played)).filter((line) => special.has(line))).toEqual([]);
  });

  it("opens with the round, the game and how the series stands", () => {
    const [played] = games;
    const first = said(hear(played, place()), "welcome").join(" ");
    expect(first).toContain("This is game one of the semifinal.");
    expect(first).not.toContain("The series");
    const third = said(
      hear(played, place({ round: "final", number: 3, bestOf: 5, wins: [2, 0] }), 1.4),
      "welcome",
    ).join(" ");
    expect(third).toContain("This is game three of the final.");
    expect(third).toContain("The visitors lead the series, two games to nothing.");
    expect(third).toContain("One more win, and the visitors are the champions.");
    const last = said(hear(played, place({ number: 3, wins: [1, 1] }), 1.4), "welcome").join(" ");
    expect(last).toContain("The series is tied at one.");
    expect(last).toContain("The winner moves on.");
  });

  it("keeps what the game is about in a short opening", () => {
    const [played] = games;
    const short = (part: Partial<SeriesPlace>) =>
      said(hear(played, place(part), 8 / 9), "welcome").join(" ");
    expect(short({})).toContain("This is game one of the semifinal.");
    for (const round of ["league_final", "final"] as const) {
      expect(short({ round, bestOf: 7, number: 5, wins: [3, 1] })).toContain("One more win");
      expect(short({ round, bestOf: 7, number: 7, wins: [3, 3] })).toMatch(/moves on|Whoever wins/);
    }
  });

  it("does not call a sweep close, or the first game of a final the last", () => {
    const heard = (part: Partial<SeriesPlace>) =>
      games.flatMap((g) => said(hear(g, place({ round: "final", bestOf: 7, ...part }), 1.4)));
    for (const winner of [0, 1] as const) {
      const wins: [number, number] = winner === 0 ? [3, 0] : [0, 3];
      expect(heard({ round: "semifinal", number: 4, wins }).join(" ")).not.toContain("let up");
    }
    expect(heard({ number: 1 }).join(" ")).not.toContain("come down to this");
  });

  it("talks about the playoffs, and about the final only in the final", () => {
    const semis = games.map((g) => said(hear(g, place())));
    for (const lines of semis) {
      expect(lines.some((l) => PLAYOFF_TALK.has(l))).toBe(true);
      expect(lines.filter((l) => talkOf("the_final").includes(l))).toEqual([]);
      expect(lines.filter((l) => talkOf("last_game").includes(l))).toEqual([]);
    }
    const finals = games.flatMap((g) =>
      said(hear(g, place({ round: "final", number: 3, wins: [1, 1] }))),
    );
    expect(finals.some((l) => talkOf("the_final").includes(l))).toBe(true);
    expect(finals.some((l) => talkOf("last_game").includes(l))).toBe(true);
  });

  it.each(["semifinal", "league_final", "final"] as const)(
    "a series won in the %s is called and celebrated",
    (round) => {
      for (const played of games) {
        const beats = hear(played, closing(played.winner, { round }));
        const ending = said(beats.slice(beats.findLastIndex((b) => b.beat === "result")));
        const calls = said(beats).filter((l) => SERIES.WON[round].includes(l));
        expect(calls).toHaveLength(1);
        expect(ending).toContain(calls[0]);
        const prize = round === "final" ? "title" : "series";
        const goodbye = said(beats, "final");
        expect(goodbye.some((l) => SERIES.AFTERWARDS_COLOR[prize].includes(l))).toBe(true);
        expect(goodbye.includes(SERIES.SEASON_SIGN_OFF[0])).toBe(round === "final");
        // The score still has to be told.
        expect(goodbye.length).toBeGreaterThan(3);
      }
    },
  );

  it("a loss for the side that could win it is only one game", () => {
    for (const played of games) {
      const beats = hear(played, closing((1 - played.winner) as 0 | 1));
      const lines = said(beats);
      expect(lines.filter((l) => texts(SERIES.WON).includes(l))).toEqual([]);
      expect(lines).toContain("The series is tied at one.");
      expect(lines).toContain(SERIES.LAST_GAME_NEXT[0]);
    }
  });

  it("counts down the last outs only when they can end the series", () => {
    const countdown = texts([SERIES.THREE_OUTS_AWAY, SERIES.ONE_OUT_AWAY]);
    let heard = 0;
    for (const played of games) {
      for (const { lines, request } of hear(played, closing(played.winner))) {
        for (const line of lines.filter((l) => countdown.includes(l.text))) {
          heard++;
          const { inning, score, atBat, outs } = request.presented;
          expect(inning).toBeGreaterThanOrEqual(9);
          expect(atBat).not.toBe(played.winner);
          expect(score[played.winner]).toBeGreaterThan(score[1 - played.winner]);
          expect(line.text.startsWith("Three")).toBe(outs === 0);
        }
      }
      const open = said(hear(played, place()));
      expect(open.filter((l) => countdown.includes(l))).toEqual([]);
    }
    expect(heard).toBeGreaterThan(4);
  });
});
