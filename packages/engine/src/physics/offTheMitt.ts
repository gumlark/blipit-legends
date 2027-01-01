import type { BallPath, BallPoint, GloveMoment, Launch, PitchFlight, Weather } from "../contract";
import { hypot, keep } from "../math";
import { ballAt, battedPath } from "./ball";
import type { BatPhysics, Vector } from "./batPhysics";
import { MITT } from "./block";
import { catcherBody } from "./bodies";
import type { OnTheMound } from "./comebacker";
import { gloveContact, outOfGlove } from "./glove";
import { headgearAtPitch } from "./headgear";
import { add, cross, dot, RADIUS, scale } from "./impact";
import { GLOVES } from "./pocket";
import type { Thing } from "./solid";
import { speedAt } from "./speedAt";

const GRAVITY = 9.81;
const STILL: Vector = { x: 0, y: 0, z: 0 };
/** Metres by which the mitt is moved off the ball until it doesn't stay in, and up to where. */
const ASIDE = 0.01;
const FARTHEST = 0.2;

/** A tip that the mitt touches and doesn't keep. */
export interface Unheld {
  /** All of its way, from the bat. */
  path: BallPath;
  /** Its way through the mitt. */
  glove?: readonly GloveMoment[];
}

interface Behind {
  weather?: Weather;
  physics?: BatPhysics;
  pitcher?: OnTheMound;
  /** The catcher's. */
  heightCm?: number;
}

/** Seconds for which he stays where the pitch found him. */
const STAYS = 0.6;

/** Where the pitch was going to be when the mitt takes it. That is where he holds it. */
const expected = ({ position, velocity }: PitchFlight): Vector | null => {
  if (!position || !velocity) return null;
  const seconds = (MITT - position[2]) / velocity[2];
  return {
    x: position[0] + velocity[0] * seconds,
    y: position[1] + velocity[1] * seconds - (GRAVITY * seconds * seconds) / 2,
    z: MITT,
  };
};

/** The tick at which this ball gets to the mitt, unless it comes down or hits something before. */
const getsThere = ({ points, lands, strikes }: BallPath): number | null => {
  const next = points.findIndex(([, , , z]) => z >= MITT);
  if (next < 1) return null;
  const [[t0, , , z0], [t1, , , z1]] = [points[next - 1]!, points[next]!];
  const tick = t0 + ((t1 - t0) * (MITT - z0)) / (z1 - z0);
  return tick < lands && !strikes?.some((strike) => strike.tick < tick) ? tick : null;
};

/** One path after the other, the second from `free` on. */
const joined = (
  first: BallPath,
  at: number,
  glove: readonly BallPoint[],
  then: BallPath,
): BallPath => {
  const free = then.startTick;
  const later = <T extends readonly [number, ...number[]]>([tick, ...rest]: T) =>
    [tick + free, ...rest] as unknown as T;
  const upTo = (tick: number) => tick < at;
  return {
    startTick: 0,
    points: [
      ...first.points.filter(([tick]) => upTo(tick)),
      ...glove,
      ...then.points.slice(1).map(later),
    ],
    spins: [
      ...(first.spins?.filter(([tick]) => upTo(tick)) ?? []),
      ...(then.spins?.map(later) ?? []),
    ],
    lands: free + then.lands,
    leaves: then.leaves,
    strikes: [
      { tick: at, id: "catcher:mitt", kind: "glove" },
      ...(then.strikes?.map((strike) => ({ ...strike, tick: strike.tick + free })) ?? []),
    ],
    ...(then.goesOn && { goesOn: true as const }),
  };
};

/**
 * What becomes of a tip that the catcher couldn't hold. He has the mitt where the pitch was going,
 * and the leather says where the ball goes from there. For the picture only: it is a foul as soon as
 * he doesn't have it. Null for one that he doesn't touch, which goes on the way it left the bat.
 */
export const offTheMitt = (
  launch: Launch,
  flight: PitchFlight,
  { weather, physics, pitcher, heightCm }: Behind,
): Unheld | null => {
  const palm = expected(flight);
  if (!palm || !launch.spin || !physics?.flyInto) return null;
  const free = battedPath(launch, 0, weather, physics, { pitcher });
  const tick = getsThere(free);
  if (tick === null) return null;
  const at = ballAt(free, tick);
  const velocity = speedAt(free, tick);

  const forward = scale(velocity, 1 / Math.sqrt(dot(velocity, velocity)));
  const level = hypot(forward.x, forward.z);
  const right = { x: forward.z / level, y: 0, z: -forward.x / level };
  const up = cross(forward, right);
  const off = add(palm, { x: at.x, y: at.height + RADIUS, z: at.z }, -1);
  const [across, high] = [dot(off, right), dot(off, up)];
  const far = hypot(across, high);
  const [toSide, toTop] = far > 0.001 ? [across / far, high / far] : [0, 1];
  // Behind the mitt there is the rest of him.
  const people = [
    ...catcherBody({ heightCm }),
    ...headgearAtPitch([{ who: "catcher", heightCm }]).map(
      ({ id, kind, parts, poseAt }): Thing => ({ id, kind, parts, pose: poseAt(0) }),
    ),
  ].map((thing): Thing => ({ ...thing, until: STAYS }));
  for (let aside = far; aside <= Math.max(far, FARTHEST); aside += ASIDE) {
    const contact = gloveContact(physics, velocity, STILL, toSide * aside, toTop * aside, {
      glove: GLOVES.catcher,
    });
    if (contact.kind === "missed") return null;
    // He didn't hold it, that much is known. So the mitt was a little farther off than that.
    if (contact.kind === "held") continue;
    const { path, glove } = outOfGlove(at, tick, contact, { weather, physics, people });
    const through = glove?.map(({ tick: when, ball }): BallPoint => [when, ...ball]);
    const touch: BallPoint = [keep(tick, 3), keep(at.x, 3), keep(at.height, 3), keep(at.z, 3)];
    return { path: joined(free, keep(tick, 3), through ?? [touch], path), ...(glove && { glove }) };
  }
  return null;
};
