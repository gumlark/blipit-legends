import type { Ballpark, BallPath, BallPoint, GroundSpot, Launch, Weather } from "../contract";
import { hypot, keep } from "../math";
import type { BallMoment, BatPhysics, Vector } from "./batPhysics";
import { inTheWay, isPitcher, type OnTheMound } from "./comebacker";
import { alongLine, BEHIND, isFair, isSurelyIn, LEG, roomAt, wallHeight } from "./field";
import { headgearAtPitch } from "./headgear";
import { RADIUS } from "./impact";
import { moundHeight } from "./mound";
import type { Thing } from "./solid";
import { velocityOf } from "./spinningPath";

/** Ticks between two points of a path in the air, besides the touches. */
const STEP = 5;

/** A ball slower than this, in metres a second, for so many seconds lies still. */
const [STILL, RESTS] = [0.3, 0.3];
/** Seconds that a ball is followed after its first touch out of play. */
const AFTER = 2;
/** And off a foul pole onto the field, where everybody sees it bounce. */
const AFTER_POLE = 4;
/** Out of play, a ball that gets there is somebody's, or never comes back. */
const STAYS: ReadonlySet<string> = new Set(["seats", "roof", "board", "darkWall", "dugout"]);
/** Has a throw or a loose ball ended up in a dugout or among the seats? Off a rail it comes back. */
export const isOutOfPlay = (
  { position: { x, z }, down, touch }: Pick<BallMoment, "position" | "down" | "touch">,
  park?: Ballpark,
): boolean => (down || (touch !== null && STAYS.has(touch.kind))) && roomAt([x, z], park) < -BEHIND;
/** Seconds after contact in which the catcher and the umpire are still where the pitch found them. */
const STAY = 0.4;
/** Whoever is in the way of a ball that goes back. */
const BEHIND_PLATE: readonly Thing[] = headgearAtPitch([{ who: "catcher" }, { who: "umpire" }]).map(
  ({ id, kind, parts, poseAt }) => ({ id, kind, parts, pose: poseAt(0), until: STAY }),
);

interface Following {
  startTick: number;
  weather?: Weather;
  ticks: number;
  /** Seconds to follow it after it comes down. */
  onGround: number;
  pitcher?: OnTheMound;
}

const spotOf = ({ x, z }: Vector): GroundSpot => [x, z];

/** Where a ball on its way from one spot to another passes first or third. */
const passing = (from: Vector, to: Vector): GroundSpot => {
  const [a, b] = [alongLine(from.x, from.z), alongLine(to.x, to.z)];
  const part = b > a ? (LEG - a) / (b - a) : 1;
  return [from.x + (to.x - from.x) * part, from.z + (to.z - from.z) * part];
};

/**
 * The path of a ball that the physics moves. Only the rules are decided here: when it is down, whether
 * it is fair, and when and how it leaves play.
 */
export const movedPath = (
  flyBall: NonNullable<BatPhysics["flyBall"]>,
  launch: Launch,
  { startTick, weather, ticks, onGround, pitcher }: Following,
): BallPath => {
  const [x, y, z] = launch.origin ?? [0, 0.9 + RADIUS, 0];
  const start = { x, y: Math.max(RADIUS + moundHeight(x, z), y), z };
  const [sx, sy, sz] = launch.spin!;
  const points: BallPoint[] = [[0, x, start.y - RADIUS, z]];
  const spins: NonNullable<BallPath["spins"]> = [[0, sx, sy, sz]];
  const strikes: NonNullable<BallPath["strikes"]> = [];
  const park = weather?.park;

  let last: Vector = start;
  let lands: number | null = null;
  let leaves: BallPath["leaves"] = null;
  /** It touched the ground, so over the fence it is two bases and no home run. */
  let bounced = false;
  let goesOn = false;
  let [lastTick, movedAt] = [0, 0];
  /** Its first touch out of play. */
  let goneAt: number | null = null;
  /** Nothing can make it foul anymore. */
  let fair = false;

  const leave = (tick: number, how: "fence" | "bounce" | "foul") => {
    leaves ??= { tick: startTick + Math.ceil(tick), how };
  };
  const judge = (tick: number, spot: GroundSpot) => {
    if (isFair(spot)) fair = true;
    else leave(tick, "foul");
  };

  const see = ({ seconds, position, spin, down, touch }: BallMoment): boolean => {
    const tick = seconds * ticks;
    const grounded = touch?.kind === "ground";
    const onBase = touch?.kind === "base";
    const spot = spotOf(position);
    if (!leaves && touch?.kind === "pole") {
      // A foul pole is fair. Above the wall it ends the play, wherever the ball goes from there.
      fair = true;
      const top = wallHeight([position.x, -Math.abs(position.x)], park);
      if (position.y > top) leave(tick, bounced ? "bounce" : "fence");
    } else if (!leaves && !fair) {
      const beyond = alongLine(position.x, position.z) >= LEG;
      // A base is in fair ground, even when the ball meets the side of it from foul ground.
      if (onBase) fair = true;
      else if (touch && !grounded) judge(tick, spot);
      else if (beyond && lands !== null) judge(tick, passing(last, position));
      else if (beyond && grounded) judge(tick, spot);
    }
    // Off a fielder it is still in flight, so whoever catches it has an out.
    if (touch && !isPitcher(touch.id)) lands ??= tick;
    if (touch && !grounded) strikes.push({ tick, id: touch.id, kind: touch.kind });
    if (grounded || onBase) bounced = true;
    // On top of the wall it can still come back.
    if (!leaves && !isSurelyIn(position.x, position.z, park) && roomAt(spot, park) < -BEHIND)
      leave(tick, !fair && !isFair(spot) ? "foul" : bounced || !isFair(spot) ? "bounce" : "fence");

    // On top of a wall or in a corner behind it, a ball may never get down.
    const moved = hypot(hypot(position.x - last.x, position.y - last.y), position.z - last.z);
    if (moved > (STILL * (tick - lastTick)) / ticks) movedAt = tick;
    const lies = tick - movedAt > RESTS * ticks;
    if (lies && !down) leave(tick, fair || isFair(spot) ? "bounce" : "foul");
    [last, lastTick] = [position, tick];
    if (leaves && touch) goneAt ??= tick;
    // Two bases or a home run already, and back where the fielders are: only a pole does that.
    const back = leaves !== null && fair && roomAt(spot, park) > 0;
    const over =
      leaves !== null &&
      ((down && !back) ||
        lies ||
        (touch !== null && STAYS.has(touch.kind)) ||
        (goneAt !== null && tick - goneAt > (back ? AFTER_POLE : AFTER) * ticks));
    const whole = Math.abs(tick / STEP - Math.round(tick / STEP)) < 1e-9;
    const hill = moundHeight(position.x, position.z);
    // Over the mound a few ticks are too long for a straight line between two points.
    if (touch || over || whole || (hill > 0 && Math.abs(tick - Math.round(tick)) < 1e-9)) {
      const height = grounded || down ? hill : Math.max(hill, position.y - RADIUS);
      points.push([tick, keep(position.x, 3), keep(height, 3), keep(position.z, 3)]);
      if (touch || down) spins.push([tick, keep(spin.x, 3), keep(spin.y, 3), keep(spin.z, 3)]);
    }
    if (over || lands === null || tick < lands + onGround * ticks || !whole) return over;
    goesOn = true;
    return true;
  };
  flyBall(
    {
      position: start,
      velocity: velocityOf(launch),
      spin: { x: sx, y: sy, z: sz },
      weather,
      people: pitcher ? [...BEHIND_PLATE, ...inTheWay(pitcher)] : BEHIND_PLATE,
    },
    see,
  );
  const end = points[points.length - 1]![0];
  if (!goesOn && !fair && !isFair(spotOf(last))) leave(end, "foul");
  return {
    startTick,
    points,
    spins,
    lands: lands ?? end,
    leaves,
    ...(strikes.length > 0 && { strikes }),
    ...((goesOn as boolean) && { goesOn: true as const }),
  };
};
