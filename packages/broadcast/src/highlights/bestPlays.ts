import type {
  PickoffEvent,
  PitchEvent,
  PlayEvent,
  StealEvent,
} from "@feat/gameplay/context/playEvents";

import { significanceOf } from "../timeline/significance";

export type Highlight = PitchEvent | StealEvent | PickoffEvent;

export interface BestPlays {
  plays: readonly Highlight[];
  /** The game was opened from a save partway, so earlier plays are missing. */
  partial: boolean;
}

/** Plays remembered while a game goes on. The least of them make way for better ones. */
const KEEP = 40;
/** Longest and shortest reel, where the game offers enough. */
const MOST = 8;
const FEWEST = 5;
/** Runs tell the story of a game better than a strikeout, above all those that turn it. */
const FOR_SCORING = 0.2;
const FOR_TURNING = 0.2;
/** Big enough to be shown for its own sake, and big enough to fill a short reel. */
const WORTH_SHOWING = 0.33;
const WORTH_KEEPING = 0.2;
/** No more than this many of one kind, so a pitchers' duel is not eight strikeouts. */
const MOST_ALIKE = 2;
const PLENTIFUL = new Set(["strikeout", "steal", "pickoff", "walk", "double_play"]);
/** They can matter a lot and are still nothing to look at, unless somebody scores. */
const PLAIN = new Set(["reached_on_error", "walk", "ground_out", "fielders_choice"]);

const kindOf = (play: Highlight): string =>
  play.kind === "pitch" ? (play.result ?? "") : play.kind;

const isPlain = (play: Highlight): boolean =>
  PLAIN.has(kindOf(play)) && play.runs === 0 && !play.endsGame;

/** Ties the game or puts the batting side ahead. */
const turnsGame = ({ before, after, battingTeam: team }: Highlight): boolean => {
  const lead = ({ score }: typeof before): number => score[team] - score[1 - team];
  return (lead(before) < 0 && lead(after) >= 0) || (lead(before) === 0 && lead(after) > 0);
};

const worthOf = (play: Highlight): number =>
  significanceOf(play) +
  (play.runs > 0 ? FOR_SCORING : 0) +
  (play.runs > 0 && turnsGame(play) ? FOR_TURNING : 0);

const isCandidate = (event: PlayEvent): event is Highlight =>
  (event.kind === "steal" ||
    (event.kind === "pickoff" && (event.outs > 0 || event.runs > 0)) ||
    (event.kind === "pitch" && event.result !== null)) &&
  worthOf(event) >= WORTH_KEEPING &&
  !isPlain(event);

const byWorth = (a: Highlight, b: Highlight): number => worthOf(b) - worthOf(a) || a.seq - b.seq;
const inOrder = (a: Highlight, b: Highlight): number => a.seq - b.seq;

/** Opened from a save after somebody had already pitched. */
const isPartway = ({ after }: PlayEvent): boolean =>
  after.inning > 1 || after.atBat !== 0 || after.pitcherPitchCount.some((count) => count > 0);

/** Whether earlier plays are missing, going by the last new or restored game. */
export const joinsPartway = (known: boolean, events: readonly PlayEvent[]): boolean => {
  const opened = events.findLast(({ kind }) => kind === "session");
  return opened ? isPartway(opened) : known;
};

/** Adds what just happened to the plays worth remembering. A new or restored game starts over. */
export const rememberPlays = (
  known: readonly Highlight[],
  events: readonly PlayEvent[],
): readonly Highlight[] => {
  const start = events.findLastIndex(({ kind }) => kind === "session") + 1;
  const fresh = events.slice(start).filter(isCandidate);
  if (start === 0 && !fresh.length) return known;
  const all = [...(start > 0 ? [] : known), ...fresh];
  return all.length <= KEEP ? all : all.sort(byWorth).slice(0, KEEP).sort(inOrder);
};

/** The play that put the winner ahead for good. */
const decider = (
  plays: readonly Highlight[],
  final = plays.at(-1)?.after.score,
): Highlight | undefined => {
  if (!final || final[0] === final[1]) return undefined;
  const winner = final[0] > final[1] ? 0 : 1;
  return plays.findLast(({ before, after }) => {
    const lead = ({ score }: typeof before): number => score[winner] - score[1 - winner];
    return lead(before) <= 0 && lead(after) > 0;
  });
};

/** Not always one of the best plays: a wild pitch can end a game. */
export const endsGame = (event: PlayEvent): boolean => "endsGame" in event && event.endsGame;

/** Whether it helped the side that won: a run or a base for them, or a plain out for the others. */
const helpedToWin = (play: Highlight, { score }: Highlight["after"]): boolean => {
  if (score[0] === score[1]) return false;
  const winner = score[0] > score[1] ? 0 : 1;
  return play.battingTeam === winner
    ? play.outs === 0 || play.runs > 0
    : play.outs > 0 && play.runs === 0;
};

const PROUD = new Set(["homerun", "triple", "double", "single", "sacrifice_fly"]);
/** Outs, errors and walks bring in runs too, but nobody remembers a game by one. */
const isModest = (play: Highlight, winner: number): boolean =>
  play.battingTeam === winner && play.kind === "pitch" && !PROUD.has(play.result ?? "");

/** The first run is only the first run. From these innings on, the lead for good is what decided it. */
const DECIDING = 5;
/** And from this one on, a lead or a tie is remembered even if it did not last. */
const LATE = 7;
/** With a lead like this, one more run is only one more run. */
const SAFE_LEAD = 4;
const FOR_PADDING = -0.3;

/**
 * The biggest play of a finished game, by the side that won it. The last out ends every game, so
 * it is never the one; a hit that wins it on the spot is. Null before `last` has ended the game, and
 * when part of it was not seen.
 */
export const playOfTheGame = (
  { plays, partial }: BestPlays,
  last: PlayEvent | undefined,
): Highlight | null => {
  if (partial || !last || !endsGame(last)) return null;
  const { score } = last.after;
  const winner = score[0] > score[1] ? 0 : 1;
  const decisive = decider(plays, score);
  const weight = (play: Highlight): number => {
    const own = significanceOf(play) + (play.runs > 0 ? FOR_SCORING : 0);
    if (play === decisive) return own + (play.inning >= DECIDING ? FOR_TURNING : 0);
    const { score: was } = play.before;
    if (was[winner] - was[1 - winner] >= SAFE_LEAD) return own + FOR_PADDING;
    if (!(play.runs > 0 && turnsGame(play))) return own;
    return own + (play.inning >= LATE ? FOR_TURNING : -FOR_TURNING);
  };
  const eligible = plays.filter(
    (play) => (!play.endsGame || play.runs > 0) && helpedToWin(play, last.after),
  );
  const proud = eligible.filter((play) => !isModest(play, winner));
  // Of two that weigh the same, the later one is what people still talk about on the way home.
  const [best] = (proud.length ? proud : eligible).sort(
    (a, b) => weight(b) - weight(a) || b.seq - a.seq,
  );
  return best ?? null;
};

/** The best plays of a finished game, in the order they happened. */
export const pickHighlights = (plays: readonly Highlight[]): Highlight[] => {
  const picked: Highlight[] = [];
  const decisive = decider(plays);
  const ranked = [...plays].sort(byWorth);
  if (decisive) ranked.unshift(decisive);
  // Even a high-scoring game must keep its final out.
  const last = plays.at(-1);
  if (last?.endsGame) ranked.unshift(last);
  for (const play of ranked) {
    if (picked.length === MOST) break;
    if (picked.length >= FEWEST && worthOf(play) < WORTH_SHOWING) break;
    if (picked.includes(play)) continue;
    const kind = kindOf(play);
    const alike = picked.filter((other) => kindOf(other) === kind).length;
    if (PLENTIFUL.has(kind) && alike >= MOST_ALIKE && !play.endsGame) continue;
    picked.push(play);
  }
  return picked.sort(inOrder);
};
