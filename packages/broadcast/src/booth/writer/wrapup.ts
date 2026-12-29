import type { State } from "@feat/gameplay/context/index";

import { finalInning } from "../../finalInning";
import type { BoothLine } from "../types";
import { credit } from "./commercials";
import type { Booth } from "./context";
import { color, pbp, PRIORITY } from "./context";
import { spokenPlayer, spokenTeam } from "./names";
import * as BREAK from "./phrases/breaks";
import { finalThought } from "./thoughts";
import type { Tokens } from "./tokens";
import { teamTokens } from "./tokens";
import { battingLines, largestDeficit } from "./view";
import { listOf, plural, secondsFor, spell } from "./words";

const inningsWords = (outs: number): string => {
  const whole = Math.floor(outs / 3);
  const part = ["", " and a third", " and two-thirds"][outs % 3];
  return `${spell(whole)}${part} ${whole === 1 && !part ? "inning" : "innings"}`;
};

interface Star {
  tokens: Tokens;
  bank: readonly string[];
  starter?: boolean;
}

/** A dominant start beats a big day at the plate; otherwise the winners' most productive bat. */
const pickStar = (state: State, winner: 0 | 1): Star | null => {
  const ace = [...(state.pitcherGameLog[winner] ?? [])].sort(
    (a, b) => b.outsPitched - a.outsPitched,
  )[0];
  if (ace && ace.outsPitched >= 18 && ace.runsAllowed <= 2 && ace.strikeoutsRecorded >= 5) {
    const runs =
      ace.runsAllowed === 0 ? "nothing across" : `only ${plural(ace.runsAllowed, "run")}`;
    return {
      bank: BREAK.STAR_PITCHER,
      starter:
        ace === state.pitcherGameLog[winner][0] && ace.pitcherId === state.officialScore?.winnerId,
      tokens: {
        star: spokenPlayer(state, winner, ace.pitcherId).full,
        starLine: `${inningsWords(ace.outsPitched)}, ${plural(ace.strikeoutsRecorded, "strikeout")}, ${runs}`,
      },
    };
  }
  const value = (s: ReturnType<typeof battingLines>[string]) =>
    s.hits + s.doubles + s.triples * 2 + s.homers * 3 + s.rbi;
  const best = Object.entries(battingLines(state, winner)).sort(
    ([a, x], [b, y]) => value(y) - value(x) || (a < b ? -1 : 1),
  )[0];
  if (!best || best[1].hits === 0) return null;
  const [id, s] = best;
  const feats = [
    s.homers ? (s.homers === 1 ? "a home run" : plural(s.homers, "home run")) : "",
    s.triples ? (s.triples === 1 ? "a triple" : plural(s.triples, "triple")) : "",
    s.doubles ? (s.doubles === 1 ? "a double" : plural(s.doubles, "double")) : "",
    s.rbi ? (s.rbi === 1 ? "a run batted in" : `${spell(s.rbi)} runs batted in`) : "",
  ].filter(Boolean);
  const line = `${spell(s.hits)} for ${spell(s.atBats)}`;
  return {
    bank: BREAK.STAR,
    tokens: {
      star: spokenPlayer(state, winner, id).full,
      starLine: feats.length ? `${line}, with ${listOf(feats)}` : line,
    },
  };
};

export const final = (booth: Booth, state: State): BoothLine[] => {
  const { deck } = booth;
  const [away, home] = state.score;
  if (away === home) return [];
  const winner = away > home ? 0 : 1;
  const teams = [spokenTeam(state.teamLabels[0]), spokenTeam(state.teamLabels[1])];
  const deficit = largestDeficit(state, winner);
  const low = Math.min(away, home);
  const played = finalInning(state);
  const tokens: Tokens = {
    ...teamTokens("winner", teams[winner]),
    ...teamTokens("loser", teams[1 - winner]),
    hi: spell(Math.max(away, home)),
    lo: low === 0 ? "nothing" : spell(low),
    innings: played > 9 ? spell(played) : undefined,
    deficit: spell(deficit),
  };
  const star = pickStar(state, winner);
  const call =
    deck.draw(BREAK.FINAL, tokens) ??
    deck.draw(BREAK.FINAL_WINNER, tokens) ??
    deck.draw(BREAK.FINAL_SCORE, tokens) ??
    deck.draw(BREAK.FINAL_PLAIN, tokens);
  const lines = [
    ...pbp(call, "engaged", PRIORITY.call),
    ...pbp(deck.draw(BREAK.FINAL_EXTRA, tokens), "engaged", PRIORITY.setup),
    ...color(star && deck.draw(star.bank, star.tokens, { by: "color" }), "engaged", PRIORITY.setup),
    ...color(
      deficit >= 3 ? deck.draw(BREAK.COMEBACK_FINAL, tokens, { by: "color" }) : null,
      "engaged",
      PRIORITY.insight,
    ),
  ];
  const goodbye = deck.draw(BREAK.SIGN_OFF, tokens);
  const close = pbp(goodbye, "calm", PRIORITY.setup);
  const thanks =
    call && goodbye && state.gameOver ? credit(booth, state, "postgame", lines, close) : [];
  let farewell = close;
  // Now and then he adds a thought about the game to the one about its star.
  const jimSpoke = lines.some((line) => line.speaker === "color");
  if (call && goodbye && state.gameOver && jimSpoke && deck.roll("last thought") < 0.6) {
    const spent = secondsFor([...lines, ...thanks, ...close]) + 0.9;
    // A sponsor read may have its own deadline, so he leaves that one alone.
    if (!thanks.length) lines.push(...finalThought(booth, state, booth.available - spent));
  }
  // When Jim couldn't name a star or the comeback, let him explain one fact he can say.
  if (call && goodbye && state.gameOver && !jimSpoke) {
    const thoughts = [
      ...(deficit >= 3 ? [BREAK.COMEBACK_THOUGHT] : []),
      ...(Math.abs(away - home) === 1 ? [BREAK.CLOSE_THOUGHT] : []),
      ...(low === 0 ? [BREAK.SHUTOUT_THOUGHT] : []),
      ...(star?.starter ? [BREAK.START_THOUGHT] : []),
    ];
    const fit = {
      by: "color" as const,
      // A sponsor read may have its own earlier deadline.
      maxSeconds: Math.min(
        booth.available - secondsFor([...lines, ...thanks, ...close]) - 0.9,
        (thanks[0]?.within ?? Infinity) / 1000 - secondsFor(lines) - 0.45,
      ),
      strict: true,
    };
    const goodbyeBank =
      goodbye === BREAK.BACK_AT_THE_PARK
        ? [...BREAK.SIGN_OFF_COLOR, ...BREAK.FAREWELLS]
        : BREAK.FAREWELLS;
    const thought = deck.draw(thoughts, {}, fit);
    const jim = thought
      ? color(thought, "calm", PRIORITY.insight)
      : finalThought(booth, state, fit.maxSeconds);
    if (jim.length) lines.push(...jim);
    else farewell = [...color(deck.draw(goodbyeBank, {}, fit), "calm", PRIORITY.chatter), ...close];
  }
  return [...lines, ...thanks, ...farewell];
};
