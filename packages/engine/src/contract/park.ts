import type { BallSurface } from "./game";

/** Metres up the foul line, and metres outside it. */
export type SideCorner = readonly [up: number, out: number];
/** A cross-section, seen along the wall: metres out from it, and up. */
export type CrossSection = readonly (readonly [out: number, up: number])[];

/** Rows of seats that rise away from the field. */
export interface Tier {
  /** Metres behind the wall, and above the ground, of the first row. */
  start: number;
  base: number;
  rows: number;
  tread: number;
  rise: number;
  /** How much more every row rises than the one before it. */
  growth: number;
  /** Metres from the floor of a deck to its underside. Absent for one that stands on the ground. */
  deck?: number;
}

/** Degrees from center field, on whichever side it is. */
interface Stretch {
  from: number;
  to: number;
}

/**
 * All that is built around a field, in metres and in degrees from center field. Each part is as in
 * the usual park where a park says nothing of it, and isn't there at all where it says null.
 */
export interface ParkLayout {
  /**
   * The low wall beside the field, from the foul pole to right behind the plate: the last corner is
   * 0 metres up the line, as far out on both sides. From there it goes around in a half circle.
   */
  sides: { right: readonly SideCorner[]; left: readonly SideCorner[] };
  railHeight: number;
  /** Their middle and half their length along the wall, how far they stand out in front of it. */
  dugouts: {
    up: number;
    half: number;
    ahead: number;
    back: number;
    /** The underside of the roof. */
    roof: number;
    /** In front, with a way in at either end. */
    rail: { height: number; thick: number; door: number; posts: number };
  };
  poles: { top: number; radius: number; screen: { from: number; to: number; wide: number } };
  /** From behind the plate to so many metres past both dugouts. */
  net: { top: number; out: number; thick: number; beyond: number } | null;
  /** Behind the fence. In front of them it is padding up to a height, and chain link above that. */
  pens: {
    right: Stretch | null;
    left: Stretch | null;
    padding: number;
    depth: number;
    back: number;
    side: number;
  } | null;
  /** The dark wall behind center field, and what rises in front of it. */
  batterEye: { half: number; out: number; top: number; hill: CrossSection | null } | null;
  screen: { at: number; out: number; half: number; low: number; high: number } | null;
  stands: {
    /** Metres past the foul poles at which the seats beside the field begin. */
    past: number;
    lower: Tier;
    /** The first row that is left behind the roof of a dugout. */
    overDugout: number;
    /** The wall between the decks. */
    club: { out: number; from: number; to: number } | null;
    /** It begins so many metres after the lower seats. */
    upper: { after: number; tier: Tier; canopy: CrossSection | null } | null;
    /** From so many degrees on, to where the lower seats begin. */
    corners: { from: number; tier: Tier } | null;
    alleys: (Stretch & { right: Tier | null; left: Tier | null }) | null;
    center: (Stretch & { right: Tier | null; left: Tier | null }) | null;
    /** An upper deck in right field. */
    porch: (Stretch & { tier: Tier }) | null;
  };
  /** What the parts are made of. The padding of the wall is the park's own `wall`. */
  materials: Record<
    "steel" | "concrete" | "stands" | "hill" | "chainLink" | "netting",
    BallSurface
  >;
}
