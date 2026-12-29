import type { State } from "@feat/gameplay/context/index";
import type { SeriesPlace } from "@feat/gameplay/context/seriesPlace";
import { clinches } from "@feat/gameplay/context/seriesPlace";

import type { BoothLine } from "../types";
import type { Moment } from "./banter/parse";
import type { Booth } from "./context";
import { color, pbp, PRIORITY, reply } from "./context";
import { SIGN_OFF } from "./phrases/breaks";
import * as SERIES from "./phrases/series";
import { fill, flag } from "./tokens";
import { secondsFor, spell } from "./words";

/** What the two of them say only in the playoffs. Everywhere else these give nothing back. */

const winnerOf = ({ score: [away, home] }: State): 0 | 1 => (away > home ? 0 : 1);
/** The only game in which both teams can finish the series is the last one there can be. */
const isLastGame = (series: SeriesPlace): boolean =>
  clinches(series, 0) !== null && clinches(series, 1) !== null;

/** What is true of the whole game, for choosing what to talk about. */
export const seriesMoments = (series: SeriesPlace | undefined): Moment[] => {
  if (!series) return [];
  return [
    "playoffs",
    ...(series.round === "final" ? ["the_final" as const] : []),
    ...(isLastGame(series) ? ["last_game" as const] : []),
  ];
};

const standing = (wins: SeriesPlace["wins"]): string | null => {
  const [away, home] = wins;
  if (away + home === 0) return null;
  const { tied, away: visitors, home: hosts } = SERIES.STANDING;
  const behind = Math.min(away, home);
  return fill(away === home ? tied : away > home ? visitors : hosts, {
    ahead: spell(Math.max(away, home)),
    behind: behind ? spell(behind) : "nothing",
    games: Math.max(away, home) === 1 ? "game" : "games",
  });
};

/** Says it only if it can be said: with recordings, each of these has to be there. */
const sayable = (booth: Booth, text: string | null): string | null =>
  text && booth.deck.offers([text], "play_by_play") ? text : null;

/** The greeting, or nothing when it is an ordinary game or the words are not recorded yet. */
export const seriesWelcome = (booth: Booth): BoothLine[] => {
  const { deck, series } = booth;
  if (!series) return [];
  const last = isLastGame(series);
  const stakes = clinches(series, 0) ?? clinches(series, 1);
  const side = last ? "both" : clinches(series, 0) ? "away" : "home";
  const prize = pbp(stakes && deck.draw(SERIES.STAKES[stakes][side], {}), "engaged", PRIORITY.run);
  const game = pbp(
    sayable(booth, fill(SERIES.GAME[series.round], { number: spell(series.number) })),
    "engaged",
    PRIORITY.score,
  );
  // On a short clock the greeting makes room for what this game is about.
  const hello = deck.draw(
    SERIES.WELCOME[series.round],
    { ifLastGame: flag(last) },
    { maxSeconds: booth.available - secondsFor(prize.length ? prize : game) - 0.5 },
  );
  if (!hello) return [];
  const answers = [
    ...(last ? SERIES.WELCOME_REPLY_LAST_GAME : []),
    ...(series.round === "final" ? SERIES.WELCOME_REPLY_FINAL : []),
  ];
  return [
    ...pbp(hello, "engaged", PRIORITY.call),
    ...game,
    ...pbp(sayable(booth, standing(series.wins)), "engaged", PRIORITY.setup),
    ...prize,
    ...color(
      deck.draw(answers.length ? answers : SERIES.WELCOME_REPLY, {}, { by: "color" }),
      "engaged",
      PRIORITY.insight,
    ),
  ];
};

/** What the team in the field wins if it gets the outs that are left, or null. */
const inSight = ({ series }: Booth, state: State): "title" | "series" | null => {
  const field = (1 - state.atBat) as 0 | 1;
  if (!series || state.inning < 9 || state.score[field] <= state.score[1 - field]) return null;
  return clinches(series, field);
};

/** Before the first hitter of a half-inning that can end the series, and before the last one. */
export const outsAway = (booth: Booth, state: State): BoothLine[] => {
  const prize = inSight(booth, state);
  const bank =
    prize && state.outs === 0
      ? SERIES.THREE_OUTS_AWAY[prize]
      : prize && state.outs === 2
        ? SERIES.ONE_OUT_AWAY[prize]
        : null;
  const fact = `${state.outs}outs:${state.inning}`;
  if (!bank || booth.deck.hasTold(fact)) return [];
  const text = booth.deck.draw(bank, {}, { maxSeconds: booth.available, strict: true });
  if (text) booth.deck.tell(fact);
  return pbp(text, "excited", PRIORITY.score);
};

/** This win ends the series, and the words for it are at hand. */
export const winsSeries = ({ deck, series }: Booth, after: State): boolean =>
  series !== undefined &&
  clinches(series, winnerOf(after)) !== null &&
  SERIES.WON[series.round].some((text) => deck.offers([text], "play_by_play"));

/**
 * Who has just won what. The last out often leaves no room for it, so it is offered again in each
 * wait that follows, until it has been said once.
 */
export const seriesWon = (booth: Booth, after: State, room = booth.available): BoothLine[] => {
  const { deck, series } = booth;
  if (!series || !winsSeries(booth, after) || deck.hasTold("series won")) return [];
  const text = deck.draw(SERIES.WON[series.round], {}, { maxSeconds: room, strict: true });
  if (text) deck.tell("series won");
  return pbp(text, "electric", PRIORITY.call);
};

const goesOn = (booth: Booth, series: SeriesPlace, winner: 0 | 1): BoothLine[] => {
  const { deck } = booth;
  const [away, home] = series.wins;
  const wins = [away + (winner === 0 ? 1 : 0), home + winner] as const;
  const last = isLastGame({ ...series, wins });
  const news = pbp(sayable(booth, standing(wins)), "engaged", PRIORITY.score);
  if (!last) return news;
  return [
    ...news,
    ...pbp(deck.draw(SERIES.LAST_GAME_NEXT, {}), "excited", PRIORITY.setup),
    ...reply(
      color(
        deck.draw(SERIES.LAST_GAME_NEXT_COLOR, {}, { by: "color" }),
        "engaged",
        PRIORITY.insight,
      ),
    ),
  ];
};

const party = ({ deck }: Booth, series: SeriesPlace, prize: "title" | "series"): BoothLine[] => {
  const said = deck.draw(SERIES.AFTERWARDS[prize], { ifLastGame: flag(isLastGame(series)) });
  const jim = deck.draw(SERIES.AFTERWARDS_COLOR[prize], {}, { by: "color" });
  const [agrees, hushes] = SERIES.AFTERWARDS_REPLY[prize];
  const fits =
    jim === SERIES.LET_THEM_HAVE_IT
      ? hushes
      : jim === SERIES.MUSTARD
        ? SERIES.MUSTARD_REPLY
        : agrees;
  const answer = jim && deck.draw([fits], {});
  return [
    ...pbp(said, "excited", PRIORITY.run),
    ...color(jim, "engaged", PRIORITY.score),
    ...reply(pbp(answer, "calm", PRIORITY.insight)),
  ];
};

/** The end of the broadcast, as `usual` says it, with what the game meant for the series. */
export const seriesFinal = (booth: Booth, state: State, usual: () => BoothLine[]): BoothLine[] => {
  const { series, deck } = booth;
  if (!series || state.score[0] === state.score[1]) return usual();
  const winner = winnerOf(state);
  const prize = clinches(series, winner);
  const ours = prize
    ? [...seriesWon(booth, state), ...party(booth, series, prize)]
    : goesOn(booth, series, winner);
  booth.available -= secondsFor(ours);
  const [score, ...rest] = usual();
  if (!score) return ours;
  const last = rest.at(-1);
  if (prize === "title" && last && SIGN_OFF.includes(last.text)) {
    const goodbye = deck.draw(SERIES.SEASON_SIGN_OFF, {});
    if (goodbye) rest[rest.length - 1] = { ...last, text: goodbye, priority: PRIORITY.score };
  }
  // The party comes before the numbers. Otherwise the score leads, and the series follows from it.
  return prize ? [...ours, score, ...rest] : [score, ...ours, ...rest];
};
