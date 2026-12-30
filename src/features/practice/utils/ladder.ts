/**
 * How many times slower than in a real game a pitch comes in. Only the picture is slower: the
 * engine throws and judges every pitch at full speed.
 */
export const SLOWER = [3.5, 3, 2.5, 2.1, 1.8, 1.55, 1.35, 1.15, 1] as const;

export const LEVELS = SLOWER.length;

/** This many good hits in a row, or among the last swings, bring faster pitches. */
const IN_A_ROW = 3;
const GOOD = { hits: 5, of: 8 } as const;

const clampLevel = (level: number): number => Math.min(LEVELS - 1, Math.max(0, level));

/**
 * The last swings since the level began, true for a ball that was hit well. Levels only go up by
 * themselves: going down is for the player to decide.
 */
export const hasClimbed = (swings: readonly boolean[]): boolean => {
  const inARow = swings.length - 1 - swings.lastIndexOf(false);
  const good = swings.slice(-GOOD.of).filter(Boolean).length;
  return inARow >= IN_A_ROW || good >= GOOD.hits;
};

/** So few good hits among the last swings that an easier level is worth offering. */
const HARD = { hits: 1, of: 12 } as const;
export const isTooHard = (swings: readonly boolean[]): boolean =>
  swings.length >= HARD.of && swings.slice(-HARD.of).filter(Boolean).length <= HARD.hits;

export const levelOf = (saved: unknown): number =>
  typeof saved === "number" && Number.isInteger(saved) ? clampLevel(saved) : 0;

export type Speed = "slow" | "medium" | "fast" | "real";
export const speedOf = (level: number): Speed => {
  const slower = SLOWER[clampLevel(level)]!;
  if (slower === 1) return "real";
  return slower > 2.2 ? "slow" : slower > 1.4 ? "medium" : "fast";
};

/** Seconds, in a real game's time, by which a swing may be early or late and still hit the ball hard. */
export const ON_TIME = 0.006;

export interface Forgiving {
  /** What a swing's error in time is multiplied with. */
  timing: number;
  /** How much of the hitter's own misjudging of the pitch goes into the swing. */
  read: number;
}

/** The slower the pitches, the more the bat makes up for. At a real game's speed it is a real swing. */
export const forgivingAt = (level: number): Forgiving => {
  const up = clampLevel(level) / (SLOWER.length - 1);
  return { timing: 0.3 + 0.7 * up, read: 0.5 * up };
};
