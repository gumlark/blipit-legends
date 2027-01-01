import type { FieldSpot, GroundSpot, PickoffRace, Player, Triple, Weather } from "../contract";
import { clamp, hypot } from "../math";
import { armSpeed, fieldSpeed, firstStep, releaseTime, runSpeed } from "../people";
import type { Dice } from "../random";
import { ballAt, looseFlight, thrownPath, TICKS } from "./ball";
import type { BatPhysics } from "./batPhysics";
import { BAG_AT, distance, LEG, onPath, READY } from "./field";
import { fielderTime, fromRest, REACH, runnerTime } from "./move";
import { quicknessOf } from "./quickness";

type Base = 1 | 2 | 3;
interface PickoffInput {
  base: Base;
  /** Metres toward the next base at the pitcher's first move. */
  lead: number;
  pitcher: Player;
  receiver: Player;
  runner: Player;
  dice: Dice;
  weather?: Weather;
  physics?: BatPhysics;
}

const RUBBER: GroundSpot = [0, -60.5 * 0.3048];
const COVER: Record<Base, FieldSpot> = { 1: "1B", 2: "2B", 3: "3B" };
const BACKUP: Record<Base, FieldSpot[]> = { 1: ["RF", "C"], 2: ["CF"], 3: ["LF", "C"] };

/** A missed throw stays live. Chase from the bag or intercept from the
 * defensive alignment. Backups start reading the throw at release. */
const recovery = (input: PickoffInput, race: PickoffRace, coverQuick: number) => {
  const { base, receiver } = input;
  const path = race.loose ?? race.path;
  const chase = (spot: FieldSpot, at: GroundSpot, speed: number, start: number) => ({
    spot,
    mover: {
      x: at[0],
      z: at[1],
      vx: 0,
      vz: 0,
      speed,
      quick: spot === COVER[base] ? coverQuick : 1,
    },
    start,
  });
  const fielders = [
    chase(
      COVER[base],
      BAG_AT[base],
      fieldSpeed(receiver),
      race.catchTick + TICKS * firstStep(receiver, COVER[base]),
    ),
    ...BACKUP[base].map((spot) =>
      chase(spot, READY[spot], spot === "C" ? 7.8 : 8.23, race.releaseTick + 0.45 * TICKS),
    ),
  ];
  const end = path.startTick + path.points[path.points.length - 1]![0];
  for (let tick = race.catchTick; ; tick++) {
    const { x, z, height } = ballAt(path, tick);
    if (height > REACH.standing.top) continue;
    let earliest = Infinity;
    let recoveredBy = COVER[base];
    for (const { spot, mover, start } of fielders) {
      const arrival = start + TICKS * fielderTime(mover, [x, z], REACH.standing.reach);
      if (arrival < earliest) {
        earliest = arrival;
        recoveredBy = spot;
      }
    }
    if (tick >= earliest || tick >= end)
      return { recoveryTick: Math.max(tick, earliest), recoveredBy };
  }
};

/** All clocks start at the first move. Draws describe timing and placement.
 * The caller compares the actual tag and return and rules on any loose ball. */
export const pickoffRace = (input: PickoffInput): PickoffRace => {
  const { base, pitcher, receiver, runner, lead, dice } = input;
  const error = (key: string) => dice.normal("pickoff", base, key);
  const bag = BAG_AT[base];
  const facing = (base === 1 && pitcher.throws === "L") || (base === 3 && pitcher.throws === "R");
  // The ball is already in hand. Turning to second takes longer than a snap to first.
  const turn = base === 2 ? 0.06 : facing ? -0.1 : -0.05;
  const releaseTick =
    TICKS * clamp(releaseTime("P", true) + turn + 0.045 * error("turn"), 0.38, 0.85);
  const length = distance(RUBBER, bag);
  const from: GroundSpot = [bag[0] / length, RUBBER[1] + (bag[1] - RUBBER[1]) / length];
  const speed = armSpeed(pitcher, "P") * clamp(1 + 0.035 * error("pace"), 0.84, 1.1);
  const scatter = 0.33 * (1 - 0.012 * pitcher.ratings.control);
  const height = Math.max(0.05, 0.81 + 0.22 * error("height"));
  const path = thrownPath(from, bag, speed, scatter * error("line"), releaseTick, {
    weather: input.weather,
    physics: input.physics,
    targetHeight: height,
    releaseHeight: 1.8,
  });
  const catchTick = releaseTick + path.arrives!;
  const ball = ballAt(path, catchTick);

  // A standing return reaches with a foot. A longer lead allows a dive and
  // the outstretched hand reaches farther. Scale acceleration with runner speed.
  const dive = lead >= 2.3;
  const reach = dive ? clamp((runner.heightCm ?? 183) * 0.006, 0.95, 1.25) : 0.38;
  const read = clamp(0.26 + 0.065 * error("read"), 0.12, 0.55);
  const pace = runSpeed(runner);
  const quick = quicknessOf(runner.body);
  const back = (metres: number) =>
    TICKS * (read + (runnerTime(lead - reach - metres, 0, 8.23, quick) * 8.23) / pace);
  const returnTick = lead > 0 ? back(0) : 0;
  const race: PickoffRace = {
    readTick: read * TICKS,
    releaseTick,
    catchTick,
    returnTick,
    dive,
    path,
    tagTick: null,
    tagPoint: null,
    miss: null,
  };

  // Corners hold their runners. A middle infielder must break from a
  // shortened alignment and cover more ground before the throw arrives.
  const start = base === 2 ? 2.3 : base === 3 ? 1.35 : 0.65;
  const coverQuick = quicknessOf(receiver.body);
  const covered = fromRest(
    Math.max(0, catchTick / TICKS - firstStep(receiver, COVER[base])),
    fieldSpeed(receiver),
    coverQuick,
  );
  const short = Math.max(0, start - covered);
  const wide = distance([ball.x, ball.z], bag);
  const stretch = hypot(wide, short);
  if (stretch > REACH.standing.reach || ball.height > REACH.standing.top) {
    race.miss = "throw";
  } else {
    // An off-centre strike at the rim spills away from the pocket.
    const spread = (0.026 + 0.016 * stretch) * (1 - 0.012 * receiver.ratings.fielding);
    const offset = spread * error("pocket");
    if (Math.abs(offset) > 0.085) {
      race.miss = "drop";
      const glance = clamp(offset / 0.085, -2, 2);
      const dx = bag[0] / length;
      const dz = (bag[1] - RUBBER[1]) / length;
      race.loose = looseFlight(
        [ball.x, ball.z],
        ball.height,
        { x: 2 * dx - 3 * glance * dz, y: -1, z: 2 * dz + 3 * glance * dx },
        catchTick,
        input,
      );
    }
  }
  if (race.miss) {
    return { ...race, ...recovery(input, race, coverQuick) };
  }

  // Sweep to the returning wrist or thigh. If the glove gets there
  // first, contact waits for the runner to enter the sweep.
  const along = Math.min(lead, dive ? 0.45 : 0.35);
  const [x, z] = onPath(base * LEG + along);
  const point: Triple = [x, dive ? 0.15 : 0.72, z];
  const sweep = hypot(distance([ball.x, ball.z], [x, z]), ball.height - point[1]);
  const gather = 0.25 * firstStep(receiver, COVER[base]);
  race.tagTick = Math.max(back(along), catchTick + TICKS * (gather + sweep / 8));
  race.tagPoint = point;
  return race;
};
