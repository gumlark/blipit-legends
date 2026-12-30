import { BufferAttribute, type BufferGeometry } from "three";

import type { GroundPoint, Vec3 } from "../../field/geometry";
import type { BigNetTouch } from "../../timeline/types";
import { DUGOUT, dugoutCentre, LOW_WALL_HEIGHT, NET, offsetPoint, stops } from "./layout"; // prettier-ignore

export const NET_HEIGHT = 9;
/** Metres behind the wall line that the net hangs. */
export const NET_OUT = 0.12;
/** Metres. It is drawn in pieces about this big, so that it can bulge. */
export const NET_PIECE = 0.5;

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

/** Seconds until it hangs still again. */
export const NET_STILL = 1.3;
/** Metres that the hardest ball pushes it, and the speed at which it gives most of that. */
const DEEPEST = { metres: 0.9, speed: 25 };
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

/** Metres around the ball in which the net goes with it, and from its edge to where it is free. */
const BULGE = 1.15;
const EDGE = 0.8;

const footNear = (x: number, z: number): number => {
  let [best, foot] = [Infinity, LOW_WALL_HEIGHT];
  for (const chord of CHORDS) {
    const { a, b } = chord;
    const away = Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - z);
    if (away < best) [best, foot] = [away, chord.foot];
  }
  return foot;
};

/**
 * How bright the net is and how much it covers, hanging still and where a ball has set it moving.
 * More than 1 is for the threads seen from afar, which are thinner than a point of the picture.
 */
const LOOKS = { still: [0.008, 0.16], moving: [0.5, 2.6] } as const;

/**
 * Bulges the drawn net. Null hangs it still. Hanging still it is hardly there, so that it spoils no
 * view; where it moves it catches the light. That is in the fourth number of its colors.
 */
export const createNetBulge = (geometry: BufferGeometry) => {
  const position = geometry.getAttribute("position") as BufferAttribute;
  const still = Float32Array.from(position.array);
  const color = new BufferAttribute(new Float32Array((still.length / 3) * 4), 4);
  /** From 0 for a corner that hangs still to 1. */
  const light = (i: number, share: number): void => {
    const [bright, covers] = [0, 1].map(
      (n) => LOOKS.still[n]! + (LOOKS.moving[n]! - LOOKS.still[n]!) * share,
    ) as [number, number];
    color.setXYZW(i / 3, bright, bright, bright, covers);
  };
  for (let i = 0; i < still.length; i += 3) light(i, 0);
  geometry.setAttribute("color", color);
  let shown: BigNetTouch | null = null;
  /** The corners near the ball, and how much of its push each of them gets. */
  let near: { i: number; share: number; lit: number }[] = [];
  const hangStill = (): void => {
    for (const { i } of near) for (const n of [i, i + 2]) position.array[n] = still[n]!;
    for (const { i } of near) light(i, 0);
    near = [];
    position.needsUpdate = color.needsUpdate = true;
  };
  return (touch: BigNetTouch | null, since: number): void => {
    const isOut = touch !== null && since > 0 && since < NET_STILL;
    if (!isOut) {
      if (!shown) return;
      hangStill();
      shown = null;
      return;
    }
    const { at, way, speed } = touch;
    if (shown !== touch) {
      hangStill();
      shown = touch;
      const foot = footNear(at[0], at[2]);
      for (let i = 0; i < still.length; i += 3) {
        const [x, y, z] = [still[i]!, still[i + 1]!, still[i + 2]!];
        const away = Math.hypot(x - at[0], y - at[1], z - at[2]);
        if (away > BULGE * 3) continue;
        // The rope at the top and the foot hold it.
        const held = Math.min(1, Math.max(0, Math.min(NET_HEIGHT - y, y - foot) / EDGE));
        const share = Math.exp(-((away / BULGE) ** 2));
        near.push({ i, share: held * share, lit: Math.exp(-((away / BULGE / 1.5) ** 2)) });
      }
    }
    const out = netPushed(speed, since);
    const moving = Math.min(1, since / 0.02) * (1 - since / NET_STILL);
    for (const { i, share, lit } of near) {
      light(i, lit * moving);
      position.array[i] = still[i]! + way[0] * out * share;
      position.array[i + 2] = still[i + 2]! + way[2] * out * share;
    }
    position.needsUpdate = color.needsUpdate = true;
  };
};
