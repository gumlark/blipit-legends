import type { CrossSection, ParkLayout, Tier } from "../contract";
import { PI } from "../math";

const degrees = (angle: number) => (angle * 180) / PI;

const SIDE: ParkLayout["sides"]["right"] = [
  [99.6, 5],
  [92, 5.8],
  [75, 8.6],
  [55, 12.4],
  [38, 16],
  [27, 18.1],
  [15, 18.5],
  [5, 18.5],
  [0, 18.5],
];
const EYE = { half: degrees(0.19), out: 13.93, top: 13 };
const HILL: CrossSection = [
  [0.34, 0],
  [0.34, 0.5],
  [8, 2.2],
  [EYE.out, 2.6],
  [EYE.out, 0],
];
const PEN = { from: degrees(0.44), to: degrees(0.66) };
const UPPER: Tier = {
  start: 17.5, base: 13.6, rows: 17, tread: 0.82, rise: 0.46, growth: 0.003, deck: 1.5,
}; // prettier-ignore
const bleacher = (start: number, base: number, rows: number): Tier => ({
  start, base, rows, tread: 0.82, rise: 0.36, growth: 0.004,
}); // prettier-ignore

/** The park that every team plays in for now, and whatever another one leaves out. */
export const USUAL_LAYOUT: ParkLayout = {
  sides: { right: SIDE, left: SIDE },
  railHeight: 1.1,
  dugouts: {
    up: 15,
    half: 8.5,
    ahead: 1.7,
    back: 2.3,
    roof: 2.45,
    rail: { height: 1.085, thick: 0.13, door: 2.6, posts: 4 },
  },
  // The screen is on the fair side.
  poles: { top: 24, radius: 0.09, screen: { from: 3, to: 23.5, wide: 0.594 } },
  net: { top: 9, out: 0.12, thick: 0.06, beyond: 6 },
  pens: { right: PEN, left: PEN, padding: 1.25, depth: 8.4, back: 2.3, side: 2.6 },
  batterEye: { ...EYE, hill: HILL },
  screen: { at: degrees(-0.315), out: 21.6, half: 13.7, low: 10.9, high: 30.7 },
  stands: {
    past: 9,
    lower: { start: 0.7, base: 0.75, rows: 25, tread: 0.84, rise: 0.2, growth: 0.0105 },
    overDugout: 3,
    club: { out: 21.95, from: 8.4, to: 13 },
    upper: {
      after: 6,
      tier: UPPER,
      canopy: [
        [21, 27.65],
        [21, 27.9],
        [33.8, 26.5],
        [33.8, 26.25],
      ],
    },
    corners: { from: degrees(0.67), tier: bleacher(1.2, 2.5, 20) },
    alleys: { from: degrees(0.43), to: degrees(0.67), right: bleacher(10.2, 3.6, 13), left: bleacher(10.2, 3.6, 13) }, // prettier-ignore
    center: { from: degrees(0.2), to: degrees(0.43), right: bleacher(3.4, 3.1, 17), left: bleacher(3.4, 3.1, 15) }, // prettier-ignore
    porch: { from: degrees(0.45), to: degrees(0.76), tier: { ...UPPER, start: 21.5, base: 13.2, rows: 9 } }, // prettier-ignore
  },
  // No measurement of a baseball against these was found: estimates, set beside the padding of the wall.
  materials: {
    steel: { restitution: 0.55, friction: 0.3 },
    concrete: { restitution: 0.5, friction: 0.5 },
    stands: { restitution: 0.3, friction: 0.6 },
    hill: { restitution: 0.35, friction: 0.45 },
    chainLink: { restitution: 0.2, friction: 0.5 },
    // It takes nearly all of the speed, and the ball drops down along it.
    netting: { restitution: 0.06, friction: 0.3 },
  },
};

/** The parts of a park that it can be without, each by what it is a part of. */
const MAY_LACK = new Set([
  "park.net", "park.pens", "park.batterEye", "park.screen",
  "pens.right", "pens.left", "batterEye.hill",
  "stands.club", "stands.upper", "stands.corners", "stands.alleys", "stands.center", "stands.porch",
  "upper.canopy", "alleys.right", "alleys.left", "center.right", "center.left",
]); // prettier-ignore
const MOST_ROWS = 80;

/** Every number is there, and none is below zero. Only the screen may stand to the left of center. */
const isLike = (given: unknown, usual: unknown, [of, key]: [of: string, key: string]): boolean => {
  if (given === null) return MAY_LACK.has(`${of}.${key}`);
  if (typeof usual === "number") {
    if (typeof given !== "number" || !Number.isFinite(given)) return false;
    if (key === "at") return Math.abs(given) <= 45;
    if (key === "rows") return Number.isInteger(given) && given >= 2 && given <= MOST_ROWS;
    if (key === "posts") return Number.isInteger(given) && given >= 2 && given <= 20;
    return given >= 0;
  }
  if (Array.isArray(usual)) {
    // Corners, as pairs of numbers. Three of them are the fewest that enclose anything.
    if (!Array.isArray(given) || given.length < 3) return false;
    return given.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((v) => Number.isFinite(v) && v >= 0)); // prettier-ignore
  }
  if (typeof given !== "object" || Array.isArray(given)) return false;
  const parts = given as Record<string, unknown>;
  // Any tier can be a deck.
  if (parts.deck !== undefined && !isLike(parts.deck, 0, [key, "deck"])) return false;
  return Object.entries(usual as object).every(
    ([name, part]) =>
      (name === "deck" && parts[name] === undefined) || isLike(parts[name], part, [key, name]),
  );
};

const goesAlong = ({ from, to }: { from: number; to: number }) => from < to && to <= 45;

/**
 * Whether what a park says of itself can be built, with its foul poles so far from the plate, and
 * with these side walls if it has none of its own.
 */
export const validLayout = (
  layout: Partial<ParkLayout>,
  usual: { poles: { right: number; left: number }; sides: ParkLayout["sides"] },
): boolean => {
  if (!layout || typeof layout !== "object" || Array.isArray(layout)) return false;
  for (const [name, part] of Object.entries(layout))
    if (
      !(name in USUAL_LAYOUT) ||
      !isLike(part, USUAL_LAYOUT[name as keyof ParkLayout], ["park", name])
    )
      return false;
  const { sides, dugouts, pens, stands, materials, poles: pole, screen, net, batterEye } = { ...USUAL_LAYOUT, sides: usual.sides, ...layout }; // prettier-ignore
  const ends = (["right", "left"] as const).map((side) => {
    const corners = sides[side];
    if (!corners || corners[0]![0] >= usual.poles[side] || corners.at(-1)![0] !== 0) return NaN;
    if (corners.some(([up, out], i) => out < 1 || (i > 0 && up >= corners[i - 1]![0]))) return NaN;
    // The dugouts fit between the plate and the corner by the pole.
    if (dugouts.up + dugouts.half > corners[0]![0]) return NaN;
    return corners.at(-1)![1];
  });
  // The bases need their room, and the wall behind the plate is one half circle.
  if (!(ends[0]! >= 5) || ends[0] !== ends[1]) return false;
  if (dugouts.half < dugouts.rail.door + 0.5 || dugouts.up < dugouts.half) return false;
  if (dugouts.roof <= dugouts.rail.height || dugouts.ahead >= ends[0]!) return false;
  if (pole.top <= pole.screen.to || pole.screen.from >= pole.screen.to || !pole.radius)
    return false;
  if (net && (!net.thick || net.top <= dugouts.roof + 0.4)) return false;
  if (screen && (screen.low >= screen.high || !screen.half)) return false;
  if (pens && ![pens.right, pens.left].every((pen) => !pen || goesAlong(pen))) return false;
  if (pens && (!pens.depth || !pens.back || !pens.side)) return false;
  if (batterEye && !(batterEye.half > 0 && batterEye.half < 45)) return false;
  const { alleys, center, porch, corners, club } = stands;
  if (![alleys, center, porch].every((part) => !part || goesAlong(part))) return false;
  if ((corners && corners.from >= 45) || (club && club.from >= club.to)) return false;
  return Object.values(materials).every(({ restitution }) => restitution <= 1);
};
