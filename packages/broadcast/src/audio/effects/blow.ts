import type { SoundId, Touch } from "@blipit/scene3d/timeline/types";

/** What a blow is like for whoever makes the sound of it. Each step of it is one more sound to make. */
export interface Blow {
  /** 0 hardly touches it, 1 is as hard as it usually gets. */
  hard: number;
  /** 0 goes straight into it, 1 only brushes along it, by its way or by its spin. */
  brush: number;
  /** 0 on the best spot of a bat, 1 at its tip, -1 down by the hands. */
  miss: number;
}

/** The blow that every sound is made for. All others only take something away from it. */
export const SQUARE: Blow = { hard: 1, brush: 0, miss: 0 };

export const isSquare = ({ hard, brush, miss }: Blow): boolean =>
  hard === 1 && brush === 0 && miss === 0;

/** From where to where something counts, in m/s, or as slip for each m/s of speed. */
type Span = readonly [from: number, to: number];
interface Scale {
  hard: Span;
  brush: Span;
  /** How fast a ball leaves a bat. Off its end, or topped, it does so slowly however hard the swing. */
  out?: Span;
}

/** From three whole games: a bat and a ball that meet well do so at 57 to 72 m/s, a foul at 7 to 72. */
const BAT: Scale = { hard: [8, 57], brush: [0.5, 1.7], out: [18, 42] };
/** A toss comes at 8, a throw at 25 and a fastball at 34 to 44. */
const LEATHER: Scale = { hard: [5, 34], brush: [1, 4] };
/**
 * Most hops come down at 2 to 9 and slide as well, and those have the full sound: how loud it is
 * comes from the speed. Only one that hardly hops any more is duller, and one that skids brushes.
 */
const GRASS: Scale = { hard: [0.5, 2.5], brush: [7, 14] };
const DIRT: Scale = { hard: [0.5, 5], brush: [3, 8] };
const WALL: Scale = { hard: [3, 22], brush: [1, 4] };
const GEAR: Scale = { hard: [4, 30], brush: [0.6, 3] };

const SCALES: Partial<Record<SoundId, Scale>> = {
  bat_solid: BAT,
  bat_weak: BAT,
  bat_foul: BAT,
  glove_pop: LEATHER,
  glove_catch: LEATHER,
  grass: GRASS,
  dirt: DIRT,
  wall: WALL,
  mask: GEAR,
  helmet: GEAR,
  body: GEAR,
  chest: GEAR,
  shin: GEAR,
};

/** Metres off the best spot of the bat that nobody hears, and at which it couldn't be worse. */
const OFF: Span = [0.03, 0.14];
/** How many different ones there are of each, so that most are made once and heard again. */
const STEPS = { hard: 10, brush: 4, miss: 4 };

const share = (value: number, [from, to]: Span) =>
  Math.max(0, Math.min(1, (value - from) / (to - from)));
const round = (value: number, steps: number) => Math.round(value * steps) / steps;

/** Null for a sound that is always the same. */
export const blowOf = (sound: SoundId, { speed, slip, out, off = 0 }: Touch): Blow | null => {
  const scale = SCALES[sound];
  if (!scale) return null;
  const hard = share(speed, scale.hard);
  const left = scale.out && out !== undefined ? share(out, scale.out) : 1;
  return {
    hard: round(Math.min(hard, left), STEPS.hard),
    brush: round(share(slip / Math.max(speed, 1), scale.brush), STEPS.brush),
    miss: Math.sign(off) * round(share(Math.abs(off), OFF), STEPS.miss),
  };
};

/** From a hardly heard one to the full one. */
export const between = (from: number, to: number, k: number): number =>
  k === 1 ? to : from + (to - from) * k;
