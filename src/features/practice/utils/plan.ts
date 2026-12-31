/**
 * What the batter can mean to do with a pitch, said before it is thrown: a shape drawn anywhere on
 * the picture, a key, or a button. A tap alone is a swing and needs no plan.
 */
export type Plan = "bunt" | "protect" | "take";

export interface Point {
  x: number;
  y: number;
}

/** Pixels of a way that is still a tap. */
const TAP = 14;
/** A circle goes this many times around what it covers, and ends near where it began. */
const AROUND = { way: 1.9, apart: 0.45, across: 30 } as const;
/** A flat line rises or falls by this share of its length at most, and is this many pixels long. */
const FLAT = { rise: 0.4, long: 60 } as const;
/** Pixels that the middle of a V is below both of its ends, and that its ends are apart. */
const DEEP = 25;

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The corners of a way, with everything that strays less than `by` from a straight line left out. */
const corners = (way: Point[], by: number): Point[] => {
  if (way.length < 3) return way;
  const first = way[0]!;
  const last = way[way.length - 1]!;
  const long = apart(first, last) || 1;
  let at = 0;
  let most = 0;
  way.forEach((point, i) => {
    const across = Math.abs(
      (last.x - first.x) * (first.y - point.y) - (first.x - point.x) * (last.y - first.y),
    );
    const off = long > 1.5 ? across / long : apart(first, point);
    if (off > most) [most, at] = [off, i];
  });
  if (most <= by) return [first, last];
  return [...corners(way.slice(0, at + 1), by).slice(0, -1), ...corners(way.slice(at), by)];
};

/** The plan that a drawn shape says, "tap" for no shape at all, and null for one that says nothing. */
export const planOf = (way: Point[]): Plan | "tap" | null => {
  let long = 0;
  for (let i = 1; i < way.length; i++) long += apart(way[i - 1]!, way[i]!);
  if (long < TAP) return "tap";
  const xs = way.map(({ x }) => x);
  const ys = way.map(({ y }) => y);
  const across = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const ends = apart(way[0]!, way[way.length - 1]!);
  if (long > AROUND.way * across && ends < AROUND.apart * across && across > AROUND.across)
    return "take";
  const [a, b, c, more] = corners(way, Math.max(TAP, across * 0.16));
  if (more) return null;
  if (!c) {
    const isFlat = Math.abs(b!.y - a!.y) < Math.abs(b!.x - a!.x) * FLAT.rise;
    return isFlat && apart(a!, b!) >= FLAT.long ? "bunt" : null;
  }
  const isV = b!.y > a!.y + DEEP && b!.y > c.y + DEEP && Math.abs(c.x - a!.x) > DEEP;
  return isV ? "protect" : null;
};
