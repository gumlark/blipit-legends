import type { Hand } from "../contract";
import type { Vector } from "./batPhysics";
import { HEADGEAR_POINTS } from "./headgearPoints";
import { headAtPitch, type HeadPose, type Standing } from "./heads";

/**
 * What a ball can hit on somebody's head. The definitions are those of `@blipit/physics`, written
 * out here because the engine imports no other package.
 */
interface Surface {
  bounce: number;
  grip: number;
}
interface Part {
  shape: { kind: "hull"; points: readonly Vector[] };
  surface: Surface;
}
export type HeadgearKind = "helmet" | "mask" | "head";
/** Whose head it is. */
export type Wearer = Standing["who"];
/** A `Mover` of `@blipit/physics`. */
export interface Headgear {
  id: `${Wearer}:${HeadgearKind}`;
  kind: HeadgearKind;
  parts: readonly Part[];
  poseAt: (seconds: number) => HeadPose;
}

/**
 * GUESSES, all of them: nobody seems to have published how fast a baseball leaves a helmet, a mask
 * or a face. A ball keeps about half its speed off something that can't give at all. A head and
 * what is on it give way, and padding soaks up more. Behind each is the range that seems possible.
 */
export const HEADGEAR_SURFACES: Record<HeadgearKind, Surface> = {
  /** Hard, smooth plastic with foam inside. Bounce 0.25 to 0.45, grip 0.15 to 0.35. */
  helmet: { bounce: 0.35, grip: 0.25 },
  /** Bars on thick pads, held by straps. Bounce 0.15 to 0.35, grip 0.2 to 0.45. */
  mask: { bounce: 0.25, grip: 0.3 },
  /** Skin over bone, or a cloth cap. Bounce 0.15 to 0.4, grip 0.3 to 0.6. */
  head: { bounce: 0.25, grip: 0.45 },
};

const hulls = (kind: HeadgearKind, mirrored = false): readonly Part[] =>
  HEADGEAR_POINTS[kind].map((flat) => {
    const points: Vector[] = [];
    for (let i = 0; i < flat.length; i += 3)
      points.push({
        x: (flat[i]! * (mirrored ? -1 : 1)) / 1000,
        y: flat[i + 1]! / 1000,
        z: flat[i + 2]! / 1000,
      });
    return { shape: { kind: "hull", points }, surface: HEADGEAR_SURFACES[kind] };
  });

const PARTS = {
  mask: hulls("mask"),
  head: hulls("head"),
  /** By the side its wearer bats from: the guard covers the ear toward the pitcher. */
  helmet: { R: hulls("helmet"), L: hulls("helmet", true) } satisfies Record<Hand, unknown>,
};

/** What somebody has on their head, ready to be put in the ball's way. */
export const headgearOf = (standing: Standing, pose: HeadPose): readonly Headgear[] => {
  const { who } = standing;
  const make = (kind: HeadgearKind, parts: readonly Part[]): Headgear => ({
    id: `${who}:${kind}`,
    kind,
    parts,
    poseAt: () => pose,
  });
  if (who === "catcher" || who === "umpire") return [make("mask", PARTS.mask)];
  if (who === "batter")
    return [make("helmet", PARTS.helmet[standing.bats]), make("head", PARTS.head)];
  return [make("head", PARTS.head)];
};

/** Everybody who is near the ball's way on a pitch, in the order in which Rapier gets them. */
export const headgearAtPitch = (people: readonly Standing[]): readonly Headgear[] =>
  people.flatMap((standing) => headgearOf(standing, headAtPitch(standing)));

export interface BallNow {
  /** Its centre. */
  position: Vector;
  velocity: Vector;
  spin: Vector;
}
interface Moment extends BallNow {
  seconds: number;
  touch: { id: string; kind: string } | null;
}
/** `flyBall` of `@blipit/physics` with Rapier, the baseball and the park already filled in. */
export type FlyPast = (
  thrown: BallNow,
  movers: readonly Headgear[],
  see: (moment: Moment) => boolean | void,
) => void;

export interface HeadHit {
  who: Wearer;
  kind: HeadgearKind;
  /** After the ball was let go. */
  seconds: number;
  /** How fast the ball was, m/s. */
  speed: number;
  /** The ball as it leaves. */
  after: BallNow;
}

const speedOf = ({ x, y, z }: Vector) => Math.sqrt(x * x + y * y + z * z);
const copy = ({ x, y, z }: Vector): Vector => ({ x, y, z });

/**
 * Lets the ball go, for example after a foul tip, and says whose helmet, mask or face it strikes
 * first and how it comes off. Whether that is a foul, a dead ball or a play is for the referee.
 * `within` is the longest that the answer matters, in seconds.
 */
export const strikesHead = (
  fly: FlyPast,
  ball: BallNow,
  heads: readonly Headgear[],
  within = 1,
): HeadHit | null => {
  let hit: HeadHit | null = null;
  let speed = speedOf(ball.velocity);
  fly(ball, heads, ({ seconds, position, velocity, spin, touch }) => {
    const head = touch && heads.find(({ id }) => id === touch.id);
    if (head) {
      const who = head.id.slice(0, head.id.indexOf(":")) as Wearer;
      const after = { position: copy(position), velocity: copy(velocity), spin: copy(spin) };
      hit = { who, kind: head.kind, seconds, speed, after };
      return true;
    }
    speed = speedOf(velocity);
    return seconds >= within;
  });
  return hit;
};
