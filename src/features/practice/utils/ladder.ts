/**
 * How many times slower than in a real game a pitch comes in. Only the picture is slower: the
 * engine throws and judges every pitch at full speed.
 */
export const SLOWER = [3.5, 3, 2.5, 2.1, 1.8, 1.55, 1.35, 1.15, 1] as const;

export interface Rung {
  level: number;
  /** Swings in a row that touched the ball, or below zero that didn't. */
  run: number;
}

export const FIRST_RUNG: Rung = { level: 0, run: 0 };
/** In a row, before the pitches change speed. */
const ENOUGH = 2;

const clampLevel = (level: number): number => Math.min(SLOWER.length - 1, Math.max(0, level));

/** Two that touch the ball bring faster pitches, and two misses slower ones. */
export const climb = ({ level, run }: Rung, touched: boolean): Rung => {
  const next = touched ? Math.max(0, run) + 1 : Math.min(0, run) - 1;
  if (Math.abs(next) < ENOUGH) return { level, run: next };
  return { level: clampLevel(level + Math.sign(next)), run: 0 };
};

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
