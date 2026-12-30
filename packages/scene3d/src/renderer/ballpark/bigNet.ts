import { BALL_RADIUS, type GroundPoint, type Vec3 } from "../../field/geometry";
import { DUGOUT, dugoutCentre, LOW_WALL_HEIGHT, NET, offsetPoint, stops } from "./layout"; // prettier-ignore

export const NET_HEIGHT = 9;
/** Metres behind the wall line that the net hangs. */
export const NET_OUT = 0.12;

/** A stretch of the big net along the wall, and what it stands on: the low wall or a dugout. */
interface Stretch {
  from: number;
  to: number;
  foot: number;
}

export const NET_STRETCHES: readonly Stretch[] = (() => {
  const half = DUGOUT.length / 2;
  const foot = LOW_WALL_HEIGHT;
  const roof = DUGOUT.roof + 0.36;
  const [right, left] = [dugoutCentre(1), dugoutCentre(0)].sort((a, b) => a - b) as [
    number,
    number,
  ];
  return [
    { from: NET.from, to: right - half, foot },
    { from: right - half, to: right + half, foot: roof },
    { from: right + half, to: left - half, foot },
    { from: left - half, to: left + half, foot: roof },
    { from: left + half, to: NET.to, foot },
  ];
})();

interface Chord {
  a: GroundPoint;
  b: GroundPoint;
  foot: number;
  /** Away from the field. */
  way: Vec3;
}

const CHORDS: readonly Chord[] = NET_STRETCHES.flatMap(({ from, to, foot }) => {
  const line = stops(from, to, 1.5).map((u) => offsetPoint(u, NET_OUT));
  return line.slice(1).map((b, i): Chord => {
    const a = line[i]!;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, b, foot, way: [(b[1] - a[1]) / long, 0, -(b[0] - a[0]) / long] };
  });
});

/** Where a ball meets the big net. */
export interface BigNetHit {
  at: Vec3;
  /** Out of the net, away from the field. */
  way: Vec3;
  /** How far along from the first place to the second. */
  share: number;
}

/**
 * What a ball that would fly straight from `a` to `b` meets of the net behind the plate, if anything.
 * With `orWall` also what it stands on.
 */
export const bigNetBetween = (a: Vec3, b: Vec3, orWall = false): BigNetHit | null => {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  let first: BigNetHit | null = null;
  for (const { a: p, b: q, foot, way } of CHORDS) {
    const speed = dx * way[0] + dz * way[2];
    // A ball that comes down from the seats passes it from behind.
    if (speed <= 0) continue;
    const share = ((p[0] - a[0]) * way[0] + (p[1] - a[2]) * way[2]) / speed;
    if (share < 0 || share > 1 || (first && share >= first.share)) continue;
    const at: Vec3 = [a[0] + dx * share, a[1] + dy * share, a[2] + dz * share];
    if ((at[1] < foot && !orWall) || at[1] > NET_HEIGHT) continue;
    const [ex, ez] = [q[0] - p[0], q[1] - p[1]];
    const along = ((at[0] - p[0]) * ex + (at[2] - p[1]) * ez) / (ex * ex + ez * ez);
    if (along < 0 || along > 1) continue;
    first = { at, way, share };
  }
  return first;
};

/** The place along the wall of a spot on the net, and the foot of the net there. */
export const netPlaceOf = ([x, , z]: Vec3): { u: number; foot: number } => {
  let best = { u: 0, foot: 0, away: Infinity };
  for (const { from, to, foot } of NET_STRETCHES)
    for (const u of stops(from, to, 0.05)) {
      const [px, pz] = offsetPoint(u, NET_OUT);
      const away = Math.hypot(px - x, pz - z);
      if (away < best.away) best = { u, foot, away };
    }
  return best;
};

/** Metres from its foot and its rope to where it is free. */
const EDGE = 1.3;
/** Share of a push that is left at a height, since its foot and its rope hold it. */
export const netFree = (y: number, foot: number): number =>
  Math.min(1, Math.max(0, Math.min(NET_HEIGHT - y, y - foot) / EDGE));

/**
 * Friction of cord on leather, an estimate, and how much a push on its skin turns a ball: it is as
 * hard to turn as a solid one.
 */
export const GRIP = 0.3;
const TURNS = GRIP / (0.4 * BALL_RADIUS);

/**
 * Share of its spin, radians a second, that a ball has left when the net has taken so many metres a
 * second off its speed. A hard foul stops spinning in a small part of the time that it takes to stop
 * it, and no friction ever turns it the other way.
 */
export const spinLeft = (spin: number, stopped: number): number =>
  spin > 0 ? Math.max(0, 1 - (TURNS * Math.max(0, stopped)) / spin) : 0;

/** Seconds until it hangs still again. */
export const NET_STILL = 2;
/** Metres that the hardest ball pushes it, and the speed at which it gives most of that. */
const DEEPEST = { metres: 1.7, speed: 24 };
const SWINGS = 2.5;

const deepest = (speed: number): number =>
  DEEPEST.metres * (1 - Math.exp(-Math.max(0, speed) / DEEPEST.speed));
/** Seconds until it gives no further. It starts out as fast as the ball. */
const givesFor = (speed: number): number => (deepest(speed) * Math.PI) / 2 / Math.max(1, speed);

/** Seconds from the touch until the net has thrown the ball back to where it hung. */
export const netHolds = (speed: number): number => {
  const gives = givesFor(speed);
  return gives + (NET_STILL - gives) / (2 * SWINGS);
};

/**
 * Metres that the net is out where the ball met it, `since` seconds ago. Then it swings to and fro.
 * How far a real one gives is an estimate from watching games: no measurement was found.
 */
export const netPushed = (speed: number, since: number): number => {
  if (since <= 0 || since >= NET_STILL) return 0;
  const [deep, gives] = [deepest(speed), givesFor(speed)];
  if (since < gives) return deep * Math.sin((since / gives) * (Math.PI / 2));
  const rest = (since - gives) / (NET_STILL - gives);
  return deep * Math.cos(rest * Math.PI * SWINGS) * (1 - rest) ** 2;
};
