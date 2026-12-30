import type { PitchEvent } from "@feat/gameplay/context/playEvents";

/** The part of the ball that the bat struck. "under" is a bat that came in too low. */
export type Part = "top" | "middle" | "under";
/** The part of the bat that struck it. */
export type Wood = "handle" | "sweet" | "end";

export interface Contact {
  /** From -1, the top of the ball, to 1, the underside. Within `MIDDLE` of 0 the ball is hit squarely. */
  low: number;
  height: Part;
  wood: Wood;
}

/**
 * How steeply the bat pushes the ball up, from -1 to 1, where hard line drives and long flies
 * begin and end. Below it come grounders, above it pop-ups and fouls straight back.
 */
const SQUARE = { from: 0.04, to: 0.5 } as const;
const CENTER = (SQUARE.from + SQUARE.to) / 2;
/** Farther from the center than this is as far as it gets. */
const FARTHEST = 0.77;
export const MIDDLE = (SQUARE.to - CENTER) / FARTHEST;
/** Metres from where the hands turn the bat. Outside of these it loses much of its speed. */
const SWEET = { from: 0.62, to: 0.76 } as const;

/** Where the bat met the ball, as the engine measured it. Null for a miss or the slightest brush. */
export const contactOf = ({ recorded }: PitchEvent): Contact | null => {
  const bat = recorded?.launch?.bat;
  if (!bat) return null;
  const { direction, pivot, point, normal } = bat;
  const push = normal[1];
  const out = direction.reduce((sum, d, i) => sum + d * (point[i]! - pivot[i]!), 0);
  return {
    low: Math.max(-1, Math.min(1, (push - CENTER) / FARTHEST)),
    height: push < SQUARE.from ? "top" : push > SQUARE.to ? "under" : "middle",
    wood: out < SWEET.from ? "handle" : out > SWEET.to ? "end" : "sweet",
  };
};
