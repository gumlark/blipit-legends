/** How much closer a viewer in the stands can look: leaning in a little, then with binoculars. */

/** As much as leaning forward and squinting would do. */
const LEAN = 1.4;
/** What binoculars do at first, and what the longest ones do: enough to see the grass between a player's shoes. */
const GLASSES = { from: 2.8, to: 20 };
/** From here on they rest on something, or hands would shake the picture. */
const RESTED = 8;
/** How far past leaning a viewer has to ask before they are raised as far as they go. */
const ASK = 6;

/** Percentages of stage width and height. The smaller measurement keeps both lenses round. */
export const EYEPIECE = {
  radius: { width: 30, height: 48 },
  offset: { width: 19, height: 36 },
  clear: 91,
};

/** Height of the clear overlap at the centre, as a fraction of the picture height. */
export const clearHeight = (aspect: number, room = 1): number => {
  const { radius, offset, clear } = EYEPIECE;
  const r = Math.min(radius.width * aspect, radius.height * room) * (clear / 100);
  const x = Math.min(offset.width * aspect, offset.height * room);
  return (2 * Math.sqrt(r * r - x * x)) / 100;
};

export interface CloseUp {
  /** What the viewer asked for with fingers, wheel or keys: 1 is their bare eyes. */
  asked: number;
}

export const usesGlasses = ({ asked }: CloseUp): boolean => asked > LEAN;

/** How much larger everything looks. */
export const magnified = ({ asked }: CloseUp): number =>
  asked <= LEAN
    ? asked
    : GLASSES.from * (GLASSES.to / GLASSES.from) ** ((asked - LEAN) / (ASK - LEAN));

export const ask = ({ asked }: CloseUp, factor: number): CloseUp => ({
  asked: Math.min(ASK, Math.max(1, asked * factor)),
});

/** Radians that hands holding binoculars wander, sideways and up. */
export const sway = (seconds: number, zoom: number): { yaw: number; pitch: number } => {
  const hands = Math.min(1, RESTED / zoom);
  return {
    yaw: hands * (0.0011 * Math.sin(seconds * 0.83) + 0.0005 * Math.sin(seconds * 2.9 + 1)),
    pitch: hands * (0.0009 * Math.sin(seconds * 1.17 + 2) + 0.0004 * Math.sin(seconds * 3.7)),
  };
};
