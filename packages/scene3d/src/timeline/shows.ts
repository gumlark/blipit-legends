import { pick, seedOf } from "../renderer/ballpark/variety";
import { commercialBefore, promoBefore } from "./commercials";

/**
 * What the big screen puts on between innings. A race and a guessing game to look at, and two
 * for the crowd to do: clap along with the organ, or shout a needle up a dial.
 */
export type ShowKind = "derby" | "caps" | "clap" | "meter";

/** Halves since the game began, counted by the half that follows: 13 is the seventh-inning stretch. */
const halfOf = (inning: number, half: 0 | 1): number => inning * 2 + half - 2;
const CAPS = { from: 3, breaks: 3 };
const DERBY = { from: 6, breaks: 6 };
const LAST = 11;
/** Breaks left to the organist before the stretch: a park that never rests wears people out. */
const QUIET = 3;
/** After the stretch, wherever neither a commercial nor a promo is due. */
const LATE = [12, 14, 15, 16];

const planFor = (game: string): Map<number, ShowKind> => {
  const seed = seedOf(game);
  const roll = (options: number, channel: number) => Math.floor(pick(seed, 0, channel) * options);
  const plan = new Map<number, ShowKind>([
    [CAPS.from + roll(CAPS.breaks, 72), "caps"],
    [DERBY.from + roll(DERBY.breaks, 71), "derby"],
  ]);
  const shuffled = (breaks: number[]): number[] =>
    breaks.sort((a, b) => pick(seed, a, 73) - pick(seed, b, 73));

  const early = Array.from({ length: LAST - CAPS.from + 1 }, (_, i) => CAPS.from + i);
  const busy = shuffled(early.filter((at) => !plan.has(at))).slice(QUIET);
  const isFree = (at: number): boolean => {
    const [inning, half] = [Math.floor(at / 2) + 1, (at % 2) as 0 | 1];
    return !commercialBefore(game, inning, half) && !promoBefore([true], game, inning, half);
  };
  const late = shuffled(LATE.filter(isFree)).slice(0, 1);
  // Turn about, so that the same one never comes twice running.
  const first = roll(2, 74);
  [...busy.sort((a, b) => a - b), ...late].forEach((at, i) =>
    plan.set(at, (i + first) % 2 ? "clap" : "meter"),
  );
  return plan;
};

/** The show in the break before this half, if there is one. `game` is any text for the game. */
export const showBefore = (game: string, inning: number, half: 0 | 1): ShowKind | null =>
  planFor(game).get(halfOf(inning, half)) ?? null;
