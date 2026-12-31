import type { State } from "@feat/gameplay/context/index";

import type { BoothLine } from "../types";
import { pitchMoments } from "./banter/moments";
import type { Moment } from "./banter/parse";
import { credit } from "./commercials";
import type { Booth } from "./context";
import { color, mood, pbp, PRIORITY, reply } from "./context";
import { pinchHitter } from "./dugout";
import { findInsights } from "./insights";
import { INSIGHT } from "./phrases/insights";
import * as OPEN from "./phrases/opening";
import { FIRST_PITCH_RADIO, WINDUP_RADIO, WINDUP_TV } from "./phrases/pitches";
import { STARTERS_TOLD } from "./pregame";
import { spareTime } from "./spacing";
import { flag, viewTokens } from "./tokens";
import type { BoothView } from "./view";
import { buildView, leverage } from "./view";
import { estimateSeconds, ordinal } from "./words";

/** Beats before the pitch. They are given only what the audience already knows. */

/** Nobody has batted yet: every plate appearance leaves an out, a runner or a run behind. */
const isLeadoff = (view: BoothView): boolean => {
  const { state, batting } = view;
  const placed = state.inning > 9 && Boolean(state.baseLayout[1]);
  return (
    state.outs === 0 &&
    view.runnersOn === (placed ? 1 : 0) &&
    !state.inningRuns[batting][state.inning - 1]
  );
};

export const welcome = (
  booth: Booth,
  state: State,
  special: (booth: Booth) => BoothLine[] = () => [],
): BoothLine[] => {
  const view = buildView(state);
  const tokens = viewTokens(view);
  const fit = { maxSeconds: booth.available };
  const underway = state.inning > 1 || state.outs > 0 || state.atBat === 1 || view.pitches > 0;
  // A loaded game carries on as if nobody had left: no greeting, just the next batter or pitch.
  if (underway) return state.balls + state.strikes === 0 ? matchup(booth, state) : [];
  const occasion = special(booth);
  if (occasion.length) return occasion;
  // A broadcast has to say hello, so the greeting outranks the clock.
  const hello = pbp(booth.deck.draw(OPEN.WELCOME, tokens, fit), "engaged", PRIORITY.call);
  const chat = reply(
    color(
      booth.deck.draw(OPEN.WELCOME_REPLY, tokens, { by: "color" }),
      "engaged",
      PRIORITY.insight,
    ),
  );
  // Leave the whole introduction intact. When only one extra line fits,
  // Walt can read the credit in the slot for Jim's optional opening joke.
  const both = [...hello, ...chat];
  const after = credit(booth, state, "pregame", both);
  if (after.length) return [...both, ...after];
  const spot = credit(booth, state, "pregame", hello);
  return spot.length ? [...hello, ...spot] : both;
};

/** Other remarks that must come between two of the same kind, unless the moment demands it. */
const REMARK_SPACING = 9;

const insightLine = (booth: Booth, view: BoothView, budget: number): BoothLine[] => {
  const base = viewTokens(view);
  for (const insight of findInsights(view, booth.memory)) {
    if (booth.deck.hasTold(insight.fact)) continue;
    const spoken = booth.lastRemark.get(insight.bank);
    const recent = spoken !== undefined && booth.remarks - spoken < REMARK_SPACING;
    if (recent && insight.weight < 6) continue;
    const text = booth.deck.draw(
      INSIGHT[insight.bank],
      { ...base, ...insight.tokens },
      { maxSeconds: budget, strict: true, by: "color" },
    );
    // The same sentence twice in one game is what makes a booth sound canned.
    if (!text || booth.deck.hasTold(text)) continue;
    booth.deck.tell(text);
    booth.deck.tell(insight.fact);
    booth.lastRemark.set(insight.bank, booth.remarks++);
    return color(text, mood(leverage(view)), PRIORITY.insight);
  }
  return [];
};

export const matchup = (booth: Booth, state: State, live = false): BoothLine[] => {
  const { deck, style } = booth;
  const view = buildView(state);
  const tokens = viewTokens(view);
  if (deck.hasTold(pinchHitter(view.batter.id))) tokens.position = undefined;
  const energy = mood(leverage(view));
  const radio = style === "radio";
  const budget = { maxSeconds: booth.available };
  const lines: BoothLine[] = [];
  booth.sinceReset++;

  if (isLeadoff(view)) {
    // The half-inning break has usually just given the score.
    const scoreIsFresh = booth.sinceReset <= 1;
    booth.sinceReset = 0;
    const opening = state.inning === 1 && view.pitches === 0;
    if (opening && !deck.hasTold(STARTERS_TOLD))
      lines.push(...pbp(deck.draw(OPEN.STARTER, tokens), energy, PRIORITY.setup));
    const bank = scoreIsFresh ? OPEN.LEADOFF : OPEN.LEADOFF_SCORED;
    lines.push(...pbp(deck.draw(bank, tokens, budget), energy, PRIORITY.setup + 1));
  } else {
    const appearances = view.line.atBats + view.line.walks + view.line.sacFlies;
    const named =
      (appearances === 0 ? deck.draw(OPEN.INTRODUCE, tokens, budget) : null) ??
      deck.draw(OPEN.RETURNING, tokens, budget) ??
      deck.draw(OPEN.WALKED_EARLIER, tokens, budget) ??
      deck.draw(OPEN.RETURNING_PLAIN, tokens, budget);
    const withOutsIf = (fits: boolean) =>
      deck.draw(OPEN.INTRODUCE_WITH_OUTS, { ...tokens, ifOuts: flag(fits) }, budget);
    const mayTellOuts = state.outs > 0 && view.runnersOn === 0;
    const withOuts = named ? null : withOutsIf(mayTellOuts && !booth.outsTold);
    const place = ordinal(state.batterIndex[view.batting] + 1);
    const intro =
      withOuts ??
      named ??
      deck.draw(OPEN.INTRODUCE_BY_POSITION, tokens, budget) ??
      deck.draw(OPEN.INTRODUCE_BY_PLACE, { ...tokens, place }, budget) ??
      // The outs once more are better than a hitter nobody introduces.
      withOutsIf(mayTellOuts);
    const scene = view.runnersOn > 0 ? OPEN.TRAFFIC : radio && !withOuts ? OPEN.EMPTY : null;
    const setting = scene && deck.draw(scene, tokens);
    // The situation first: "That brings up the third baseman. Two outs." sounds like an afterthought.
    const said = [setting, intro].filter(Boolean).join(" ");
    // A recorded situation and name can stand alone on a long walk-up.
    // Keep a combined take intact if either half has no recording of its own.
    if (
      live &&
      setting &&
      intro &&
      booth.available >= 12 &&
      deck.offers([setting, intro], "play_by_play")
    ) {
      lines.push(
        ...pbp(setting, energy, PRIORITY.setup),
        ...pbp(intro, energy, PRIORITY.setup + 1),
      );
    } else {
      lines.push(...pbp(said || null, energy, PRIORITY.setup + 1));
    }
    if (booth.sinceReset >= (radio ? 3 : 5)) {
      booth.sinceReset = 0;
      lines.push(...pbp(deck.draw(OPEN.RESET, tokens), energy, PRIORITY.setup));
    }
  }
  const spent = lines.reduce((sum, l) => sum + estimateSeconds(l.text), 0);
  const spare = spareTime(lines, booth.available);
  const longWalk = live && spare >= 7;
  if (longWalk || deck.roll("matchup") < (radio ? 0.75 : 0.5) + leverage(view) * 0.3) {
    const insight = insightLine(booth, view, longWalk ? spare : booth.available - spent);
    lines.push(...insight);
    if (longWalk && !insight.length && booth.banter.quietFor() >= 3) {
      lines.push(...chat(booth, view, leverage(view), spare - 1));
    }
  }
  return lines;
};

export const betweenPitches = (
  booth: Booth,
  state: State,
  minQuietPitches = 3,
  live = false,
): BoothLine[] => {
  const { deck, style, available } = booth;
  booth.banter.tick();
  const view = buildView(state);
  const stakes = leverage(view);
  const appetite = (style === "radio" ? 0.5 : 0.24) + stakes * 0.15;
  if (deck.roll("between") < appetite) {
    const lines = insightLine(booth, view, available);
    if (lines.length) return lines;
  }
  const quiet = booth.banter.quietFor();
  if (quiet >= minQuietPitches) {
    const exchange = chat(booth, view, stakes, live && available >= 8 ? available - 1 : undefined);
    if (exchange.length) return exchange;
  }
  // On a long hold, give a listener the situation again, once per count and hitter.
  if (!live || available < 11 || (!state.balls && !state.strikes)) return [];
  const tokens = viewTokens(view);
  const reminder = reminderKey(view);
  if (deck.hasTold(reminder)) return [];
  const text =
    (view.runnersOn && deck.draw(OPEN.TRAFFIC, tokens)) || deck.draw(["{count}."], tokens);
  if (text) deck.tell(reminder);
  return pbp(text, "calm", PRIORITY.setup);
};

const reminderKey = ({ state, batter }: BoothView) =>
  `reminder:${state.inning}:${state.atBat}:${batter.id}:${state.balls}:${state.strikes}`;

const chat = (booth: Booth, view: BoothView, stakes: number, window?: number): BoothLine[] => {
  const { deck, banter, style, available } = booth;
  const eager = (banter.storyDue() ? 0.36 : 0.17) + (style === "radio" ? 0.2 : 0);
  // After a long quiet spell try a complete, relevant exchange instead of rolling again.
  if ((window === undefined || banter.quietFor() < 5) && deck.roll("chat") > eager) return [];
  // With the game on the line they talk about the game or not at all.
  const tense = stakes > 0.5;
  const moments = pitchMoments(view, booth.memory).filter((m) => !tense || !IDLE.has(m));
  const { batter, pitcher } = view;
  return banter.choose({
    slot: "pitch",
    moments,
    seconds: window ?? available,
    priority: PRIORITY.chatter,
    tokens: {
      batter: batter.named ? batter.short : undefined,
      pitcher: pitcher?.named ? pitcher.short : undefined,
    },
  });
};

/** Moments that are no reason to interrupt a tight spot. */
const IDLE = new Set<Moment>(["any", "early", "late"]);

export const windup = (booth: Booth, state: State): BoothLine[] => {
  const { deck, style, available } = booth;
  const view = buildView(state);
  const visit = `first:${view.batter.id}:${state.inning}:${state.atBat}`;
  const first = state.balls === 0 && state.strikes === 0 && !deck.hasTold(visit);
  const radio = style === "radio";
  if (!radio && (first || deck.roll("windup") > 0.1 + leverage(view) * 0.35)) return [];
  if (radio && deck.roll("windup") > 0.65) return [];
  if (first) deck.tell(visit);
  const bank = first ? FIRST_PITCH_RADIO : radio ? WINDUP_RADIO : WINDUP_TV;
  const tokens = viewTokens(view);
  const fit = { maxSeconds: available, strict: true };
  const text =
    deck.draw(bank, tokens, fit) ??
    (radio &&
    booth.recorded() &&
    state.balls + state.strikes > 0 &&
    booth.banter.quietFor() >= 3 &&
    !deck.hasTold(reminderKey(view)) &&
    deck.roll("short count") < 0.4
      ? deck.draw(WINDUP_TV, tokens, fit)
      : null);
  return pbp(text, mood(leverage(view)), PRIORITY.setup);
};
