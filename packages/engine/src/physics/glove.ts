import type {
  Ballpark,
  BallPath,
  FielderNow,
  GloveMoment,
  GroundSpot,
  Triple,
  Weather,
} from "../contract";
import { clamp, hypot, keep } from "../math";
import type { Dice } from "../random";
import { ballAt, type BallSpot, type Loose, looseFlight, TICKS } from "./ball";
import type { BatPhysics, Vector } from "./batPhysics";
import { add, cross, dot, RADIUS, scale, STRUCK_BALL } from "./impact";
import { intoWall, roomAt, wallHeight } from "./park";
import {
  closedAfter,
  type Closing,
  closingOf,
  type Glove,
  gloveAt,
  GLOVES,
  inFront,
  isAround,
  isInPocket,
  READY,
  stops,
} from "./pocket";
import { speedAt } from "./speedAt";

/** An average fielder's chance to drop a ball on an ordinary play. */
const USUAL = 0.0245;

const zero = { x: 0, y: 0, z: 0 };
const length = (v: Vector) => Math.sqrt(dot(v, v));
const unit = (v: Vector) => scale(v, 1 / length(v));

/** The ball and the palm `seconds` after the touch, in metres from where the ball was then. */
interface InPark {
  seconds: number;
  ball: Vector;
  palm: Vector;
  opens: Vector;
}

/** Seconds from one look to the next at a ball that the fingers let go, and the most there are. */
const LOOKS = 0.015;
const MOST_LOOKS = 8;

/** Where a direction points once something is turned like that. */
const turnedBy = ({ x, y, z, w }: { x: number; y: number; z: number; w: number }, v: Vector) => {
  const axis = { x, y, z };
  const once = cross(axis, v);
  return add(add(v, once, 2 * w), cross(axis, once), 2);
};

/**
 * What becomes of a ball that comes at a glove. `across` and `high` are how far the palm is from
 * the ball's line, to the ball's left and up. Errors here are metres of glove placement, never a roll deciding the result.
 * Only the last segment of the flight is known to the receiver.
 */
export function gloveContact(
  physics: BatPhysics,
  incoming: Vector,
  hand: Vector,
  across: number,
  high: number,
  { glove = GLOVES.fielder, fingers = READY }: { glove?: Glove; fingers?: Closing } = {},
) {
  const v = add(incoming, hand, -1);
  const speed = length(v);
  if (!(speed >= 0.5)) return { kind: "held" } as const;
  const forward = unit(v);
  const right = hypot(v.x, v.z) > 0.001 ? unit({ x: v.z, y: 0, z: -v.x }) : { x: 1, y: 0, z: 0 };
  const vertical = cross(forward, right);
  if (physics.flyInto) {
    // The ball's own turning is left out: the flight doesn't say what is left of it.
    const start = { x: -across, y: -high, z: -inFront(glove) };
    const met = { position: start, velocity: { x: 0, y: 0, z: speed }, spin: zero };
    const closed = closedAfter(fingers);
    let after = physics.flyInto(STRUCK_BALL, met, glove.held, closed);
    if (!after) return { kind: "missed" } as const;
    // A hard ball may still be on its way out, faster than these fingers can stop it.
    const { seen } = after;
    const isIn = isInPocket(glove, after.position, seen.z);
    if (isIn && (seen.z > 0 || length(seen) <= stops(fingers, STRUCK_BALL.mass)))
      return { kind: "held" } as const;
    // It is on its own once it is clear of the leather, which can still turn it.
    for (let i = 1; i <= MOST_LOOKS && isAround(glove, after.position); i++)
      after = physics.flyInto(STRUCK_BALL, met, glove.held, closed + i * LOOKS)!;
    const inPark = ({ x, y, z }: Vector) => add(add(scale(right, x), vertical, y), forward, z);
    const exit = add(hand, inPark(after.velocity));
    const way = after.way?.map(({ seconds, ball, pouch }): InPark => {
      const place = (spot: Vector) => add(inPark(add(spot, start, -1)), hand, seconds);
      return {
        seconds,
        ball: place(ball),
        palm: place(pouch.position),
        opens: inPark(turnedBy(pouch.turn, { x: 0, y: 0, z: -1 })),
      };
    });
    return { kind: "deflected", exit, way } as const;
  }
  const centre = add(scale(right, across), vertical, high);
  const contact = physics.sweepSphereCapsule({
    duration: 0.35 / speed,
    sphere: { position: scale(forward, -0.18), velocity: v, radius: RADIUS },
    capsule: {
      start: add(centre, vertical, -0.045),
      end: add(centre, vertical, 0.045),
      radius: 0.09,
      pivot: centre,
      angularVelocity: zero,
    },
  });
  if (contact.status !== "hit") return { kind: "missed" } as const;
  const n = contact.normal;
  const closing = -dot(v, n);
  if (closing <= 0) return { kind: "missed" } as const;
  const tangent = add(v, n, closing);
  // A central hit can be enveloped. Near the rim, a faster sideways
  // component can carry the ball out before the fingers close.
  if (closing / speed >= 0.74 && length(tangent) <= 24) return { kind: "held" } as const;
  // A padded contact absorbs most of the normal speed. Keep part of the
  // sliding component and transform back into the park frame.
  const exit = add(hand, add(scale(tangent, 0.36), n, closing * 0.12));
  return { kind: "deflected", exit, way: undefined } as const;
}

/** A ball that a glove touched and didn't hold. */
export interface Dropped {
  path: BallPath;
  /** Its way through the glove, until `path` begins. */
  glove?: readonly GloveMoment[];
}

/** Between the palm and the back of the hand that is in the glove, in metres. */
const HAND = 0.06;

/** How far a glove is held back by a wall right behind it. */
const offWall = (at: BallSpot, way: readonly InPark[], weather?: Weather): GroundSpot => {
  let [most, x, z] = [0, 0, 0];
  for (const { palm } of way) {
    const spot: GroundSpot = [at.x + palm.x, at.z + palm.z];
    const over = HAND - roomAt(spot, weather?.park);
    if (over <= most || at.height + palm.y > wallHeight(spot, weather?.park)) continue;
    const [nx, nz] = intoWall(spot, weather?.park);
    [most, x, z] = [over, -nx * over, -nz * over];
  }
  return [x, z];
};

/** Whether a ball there would be in or behind the wall. */
const isInWall = (spot: GroundSpot, height: number, park?: Ballpark): boolean =>
  roomAt(spot, park) < RADIUS && height <= wallHeight(spot, park);

/** The path of a ball that jumps out of a glove, from the moment and the place at which it is free. */
export const outOfGlove = (
  at: BallSpot,
  tick: number,
  { exit, way }: { exit: Vector; way?: readonly InPark[] },
  { weather, physics, people }: Loose,
): Dropped => {
  if (!way)
    return { path: looseFlight([at.x, at.z], at.height, exit, tick, { weather, physics, people }) };
  const [bx, bz] = offWall(at, way, weather);
  const spot = ({ x, y, z }: Vector, up = 0): Triple => [
    keep(at.x + bx + x, 3),
    keep(Math.max(0, at.height + up + y), 3),
    keep(at.z + bz + z, 3),
  ];
  const glove = way.map(
    ({ seconds, ball, palm, opens }): GloveMoment => ({
      tick: keep(tick + seconds * TICKS, 3),
      ball: spot(ball),
      palm: spot(palm, RADIUS),
      opens: [keep(opens.x, 3), keep(opens.y, 3), keep(opens.z, 3)],
    }),
  );
  // A wall right behind the glove turns the ball sooner than the leather lets it go.
  const inWall = glove.findIndex(({ ball: [x, y, z] }) => isInWall([x, z], y, weather?.park));
  const seen = inWall < 0 ? glove : glove.slice(0, Math.max(1, inWall));
  const { ball, tick: free } = seen[seen.length - 1]!;
  const [x, height, z] = ball;
  const path = looseFlight([x, z], height, exit, free, { weather, physics, people });
  return seen.length > 1 ? { path, glove: seen } : { path };
};

/** Where a ball is at `tick`, how fast it comes in, and how long it has been on its way. */
const arriving = (path: BallPath, tick: number) => ({
  at: ballAt(path, tick),
  age: tick - path.startTick,
  velocity: speedAt(path, tick),
});

/** How far the hand is from the line of a batted ball, in metres, on two chances in three. */
const ASIDE = { routine: 0.032, running: 0.045 };
/** Seconds from the bat to the glove that leave no time to get set. */
const HURRIED = 0.7;

/**
 * An ordinary catch of a fly or a line drive, on the feet. `careless` is how likely this fielder is
 * to miss a hard chance, against an average one. A ball that is there at once finds the hand
 * farther from its line, and closing later.
 */
export function receiveFly(
  physics: BatPhysics,
  path: BallPath,
  tick: number,
  fielder: FielderNow,
  { running, careless }: { running: boolean; careless: number },
  dice: Dice,
  weather?: Weather,
) {
  const { at, age, velocity } = arriving(path, tick);
  const rushed = clamp(1 - age / TICKS / HURRIED, 0, 1);
  const spread = (running ? ASIDE.running : ASIDE.routine) * careless * (1 + 0.5 * rushed);
  const luck = (key: string) => dice.normal(key, fielder.spot, path.startTick);
  const closing = closingOf(careless, luck("flyCloses"));
  const contact = gloveContact(
    physics,
    velocity,
    { x: fielder.vx, y: 0, z: fielder.vz },
    spread * luck("flySide"),
    spread * luck("flyHeight"),
    {
      glove: gloveAt(fielder.spot),
      fingers: { ...closing, late: closing.late + 0.02 * rushed },
    },
  );
  if (contact.kind !== "deflected") return contact;
  return { kind: "deflected", ...outOfGlove(at, tick, contact, { weather, physics }) } as const;
}

export function receiveThrow(
  physics: BatPhysics,
  path: BallPath,
  tick: number,
  receiver: FielderNow,
  throwNo: number,
  drop: number,
  dice: Dice,
  weather?: Weather,
) {
  const { at, age, velocity } = arriving(path, tick);
  const hand = { x: receiver.vx, y: 0, z: receiver.vz };
  const reach = hypot(at.x - receiver.x, at.z - receiver.z);
  const low = clamp((0.65 - at.height) / 0.65, 0, 1);
  const high = clamp((at.height - 1.6) / 0.8, 0, 1);
  const moving = clamp(length(hand) / 8, 0, 1);
  const stretch = clamp((reach - 1.1) / 0.4, 0, 1);
  const hop = age >= path.lands && age <= path.lands + TICKS * 0.16;
  // Placement spread is a tuning parameter. The player's glove rating and
  // fatigue already feed the ordinary error risk. Draw once per receiver.
  const spread =
    (0.012 + 0.32 * clamp(drop, 0, 0.06)) *
    (1 + 0.45 * low + 0.4 * high + 0.25 * moving + 0.2 * stretch + (hop ? 0.6 : 0));
  const offset = (key: string) => spread * dice.normal(key, throwNo, receiver.spot);
  const contact = gloveContact(
    physics,
    velocity,
    hand,
    offset("gloveSide"),
    offset("gloveHeight"),
    {
      glove: gloveAt(receiver.spot),
      fingers: closingOf(drop / USUAL, dice.normal("gloveCloses", throwNo, receiver.spot)),
    },
  );
  if (contact.kind !== "deflected") return contact;
  return { kind: "deflected", ...outOfGlove(at, tick, contact, { weather, physics }) } as const;
}
