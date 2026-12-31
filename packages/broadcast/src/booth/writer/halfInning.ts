import type { State } from "@feat/gameplay/context/index";

import { fnv1a } from "@storage/hash";

import type { BoothLine } from "../types";
import { gameMoments } from "./banter/moments";
import type { Moment } from "./banter/parse";
import { commercial, gameOf } from "./commercials";
import type { Booth } from "./context";
import { color, pbp, PRIORITY, reply } from "./context";
import { spokenPlayer, spokenTeam } from "./names";
import * as BREAK from "./phrases/breaks";
import { INTRODUCE_BY_PLACE, INTRODUCE_BY_POSITION, LEADOFF } from "./phrases/opening";
import { promo } from "./promos";
import { spaceOut } from "./spacing";
import { breakThought } from "./thoughts";
import type { Tokens } from "./tokens";
import { flag, viewTokens } from "./tokens";
import { buildView } from "./view";
import { ordinal, plural, secondsFor } from "./words";

/** The longer waits: between halves, and the seventh-inning stretch. */

/** Three quick outs happen in nearly every game, so Jim remarks on them in one game of three. */
const likesQuiet = (state: State): boolean =>
  parseInt(fnv1a(`${gameOf(state)}|quiet inning`), 16) % 3 === 0;

/** The starter may have the position or inning but no recording of either name. */
const comingUp = ({ deck }: Booth, presented: State, live: boolean) => {
  const next = presented.atBat;
  const order = presented.lineupOrder[next];
  const due = [0, 1, 2].map((i) => {
    const id = order[(presented.batterIndex[next] + i) % Math.max(1, order.length)];
    return id ? spokenPlayer(presented, next, id) : null;
  });
  const coming = spokenTeam(presented.teamLabels[next]);
  const ahead: Tokens = {
    next: coming.short,
    ifPlural: flag(coming.takesPluralVerb),
    due: due.every(Boolean)
      ? `${due[0]?.short}, ${due[1]?.short}, and ${due[2]?.short}`
      : undefined,
    firstUp: due[0]?.last,
  };
  // Only use the team alone if the installed pack cannot name the next batter.
  let text = deck.draw(BREAK.DUE_UP, ahead) ?? deck.draw(BREAK.TEAM_UP, ahead);
  if (!text && live) {
    const view = viewTokens(buildView(presented));
    text =
      deck.draw(INTRODUCE_BY_POSITION, view) ??
      deck.draw(INTRODUCE_BY_PLACE, { ...view, place: ordinal(presented.batterIndex[next] + 1) }) ??
      deck.draw(LEADOFF, view);
  }
  return pbp(text, "calm", PRIORITY.insight);
};

const breakScore = ({ deck }: Booth, tokens: Tokens) => {
  const where =
    deck.draw(BREAK.LINE_AT_BREAK, tokens) ??
    deck.draw(BREAK.LEADER_AT_BREAK, tokens) ??
    deck.draw(BREAK.POINT_AT_BREAK, tokens);
  return pbp(where, "engaged", PRIORITY.score);
};

export const halfBreak = (booth: Booth, presented: State, live = false): BoothLine[] => {
  const { deck } = booth;
  booth.sinceReset = 0;
  // `presented` is already in the new half; describe the one that just finished.
  const next = presented.atBat;
  const team = (1 - next) as 0 | 1;
  const inning = next === 1 ? presented.inning : presented.inning - 1;
  if (inning < 1) return [];
  const finished = buildView({ ...presented, inning, atBat: team });
  const reached = presented.playLog.filter((p) => p.inning === inning && p.half === team);
  const walks = reached.filter((p) => p.event === 4).length;
  const hits = reached.length - walks;
  const runs = presented.inningRuns[team][inning - 1] ?? 0;
  const tokens: Tokens = {
    ...viewTokens(finished),
    point: next === 1 ? "middle" : "end",
    runsWord: plural(runs, "run"),
    hitsWord: hits > 0 ? plural(hits, "hit") : "no hits",
  };
  const quiet = reached.length === 0 && inning <= 9 && booth.memory.inOrder(next);
  const recap = runs > 0 ? BREAK.HALF_RUNS : quiet ? BREAK.HALF_IN_ORDER : BREAK.HALF_EMPTY;
  const score = breakScore(booth, tokens);
  const upNext = () => comingUp(booth, presented, live);
  const finish = (lines: BoothLine[], nextUp: BoothLine[]) =>
    spaceOut(nextUp, live ? booth.available : 0, lines);
  const sponsored = [...commercial(booth, presented), ...promo(booth, presented)];
  const hasRoom = secondsFor([...score, ...sponsored]) <= booth.available;
  // On TV the score is on the screen, so it makes way when there isn't time for both.
  if (sponsored.length && (hasRoom || booth.style === "television")) {
    return finish(hasRoom ? score : [], [...sponsored, ...upNext()]);
  }
  const half: Moment[] = [
    ...(runs > 0 ? ["break_runs" as const] : quiet ? ["break_quiet" as const] : []),
  ];
  // Between innings the conversation comes before the recap, which is on the scorebug anyway.
  const chat =
    deck.roll("break") < (booth.style === "radio" ? 0.85 : 0.62)
      ? booth.banter.choose({
          slot: "break",
          moments: [...gameMoments(finished, inning), ...half],
          seconds: booth.available - secondsFor(score),
          priority: PRIORITY.setup + 1,
        })
      : [];
  const summary = [...pbp(deck.draw(recap, tokens), "calm", PRIORITY.setup), ...score];
  const nextUp = upNext();
  if (chat.length || !summary.length || sponsored.length)
    return finish(summary, [...chat, ...nextUp]);

  // One thought in a free break. Rest each line for the rest of this game.
  const [away, home] = presented.score;
  const ideas = [
    ...(inning >= 7 &&
    away === home &&
    score[0]?.text.toLowerCase().includes(String(tokens.standing))
      ? [BREAK.TIED_BREAK]
      : []),
    ...(presented.inning > 4 && away + home === 0 ? [BREAK.SCORELESS_BREAK] : []),
    ...(quiet && likesQuiet(presented) ? [BREAK.QUIET_BREAK] : []),
  ].filter((line) => !deck.hasTold(line));
  const spare = booth.available - secondsFor([...summary, ...nextUp]) - 0.9;
  const thought = deck.draw(
    ideas,
    {},
    {
      by: "color",
      maxSeconds: spare,
      strict: true,
    },
  );
  if (thought) deck.tell(thought);
  const jim = thought
    ? color(thought, "calm", PRIORITY.insight)
    : // Now and then a break is only the crowd, more often with a picture to look at.
      deck.roll("thought") < (booth.style === "radio" ? 0.85 : 0.6)
      ? breakThought(booth, presented, spare)
      : [];
  return finish([...summary, ...reply(jim)], nextUp);
};

const song = (booth: Booth): BoothLine[] => {
  const news = pbp(booth.deck.draw(BREAK.STRETCH, {}), "engaged", PRIORITY.setup);
  const chat = booth.banter.choose({
    slot: "break",
    moments: ["stretch"],
    seconds: booth.available - secondsFor(news),
    priority: PRIORITY.insight,
  });
  if (chat.length) return [...news, ...chat];
  const answer = booth.deck.draw(BREAK.STRETCH_REPLY, {}, { by: "color" });
  return [...news, ...reply(color(answer, "calm", PRIORITY.insight))];
};

export const stretch = (booth: Booth, presented: State, live = false): BoothLine[] => {
  const opening = song(booth);
  if (!live || booth.available - secondsFor(opening) < 15) return opening;
  const score = breakScore(booth, { ...viewTokens(buildView(presented)), point: "middle" });
  booth.sinceReset = 0;
  return spaceOut([...score, ...comingUp(booth, presented, true)], booth.available, opening);
};
