import type { Hand, Launch, PitchFlight, Ratings, Strategy, SwingAnswer } from "../contract";
import { clamp, hypot, keep } from "../math";
import type { Dice } from "../random";
import { outsideBy } from "./umpire";

/**
 * What a swing comes to. A ball launched past a foul line is one a fielder may still catch: it is
 * played out, and is a foul only once it comes down.
 */
export type SwingResult =
  | { hit: "miss" }
  | { hit: "foul"; deflection?: Launch }
  /** It only brushed the bat: a strike if the catcher holds it, and otherwise a foul. */
  | { hit: "tip"; deflection: Launch }
  | { hit: "ball"; launch: Launch };

/** `room` is how far off a swing may be and still touch the ball, `drive` metres a second. */
const STYLE: Record<Strategy, { room: number; drive: number }> = {
  balanced: { room: 1, drive: 0 },
  aggressive: { room: 0.99, drive: 0.2 },
  patient: { room: 1, drive: 0 },
  contact: { room: 1.055, drive: -0.5 },
  power: { room: 0.88, drive: 1.6 },
};
/** Protecting the plate: a short swing that touches more and hits softer. */
const SHORT = { room: 1.38, drive: -4 };
/** With two strikes everyone shortens up a little. */
const TWO_STRIKES = { room: 1.07, drive: -0.5 };
const EITHER = { room: 1, drive: 0 };

/** How far off the bat may be, up or down and to the side, in zones, and in seconds. */
const ROOM = { y: 0.525, x: 1.1, at: 0.04 };
/** Up to here, in full misses, the bat still brushes the ball. */
const TIP = 1.05;
/** Degrees the ball turns for each second the bat is early or late. */
const TURN = 4600;
/** Share of its angle that a ball hit almost straight keeps; at the lines it keeps all of it. */
const MIDDLE = 0.5;
/** How far over the middle of the ball the bat hits it hardest, in full misses. */
const LOW = 0.11;
/** What each metre a second of the pitch above or below the usual one adds to a ball hit flush. */
const PACE = { usual: 40.3, gives: 0.18 };
/** Metres a second a sinker takes off the ball, because it runs in off the thick of the bat. */
const JAMS = 1.1;
/** Degrees toward the batter's own side: any ball, one hit on top, and one hit hard in the air. */
const PULLED = { any: 3, onTop: 13, hard: 5 };
/** Degrees a ball goes up or down for each full miss: a bat over the ball beats it into the ground. */
const [UP, DOWN] = [39, 80];

export interface SwingBy {
  batter: Ratings;
  side: Hand;
  strategy: Strategy;
  strikes: number;
  /** Told to protect the plate. */
  protect: boolean;
  /** Somebody swings for him, with an aim and a time of their own. */
  byHand?: boolean;
}

/** With a strike to spare, a power hitter can risk a steeper path through the zone. */
export const powerLoft = ({ strategy, strikes, protect, byHand }: SwingBy): number =>
  strategy === "power" && strikes < 2 && !protect && !byHand ? 3 : 0;

/** How far around the bat comes before a batter who tries to hold up gets it stopped. */
export const holdUp = (batter: Ratings, dice: Dice): number =>
  keep(clamp(0.5 - batter.contact * 0.004 + dice.normal("reach") * 0.2, 0.05, 1), 3);

/** Contact follows from when and where the bat came through, never from a hit-or-out roll. */
export const swingAt = (
  flight: PitchFlight,
  swing: Extract<SwingAnswer, { swing: true }>,
  by: SwingBy,
  dice: Dice,
): SwingResult => {
  const { batter, side, strategy, strikes, protect } = by;
  const style = STYLE[strategy];
  const cut = protect ? SHORT : strikes === 2 ? TWO_STRIKES : EITHER;
  // The bat doesn't get all of a pitch that is out of reach.
  const room =
    style.room *
    cut.room *
    (1 + batter.contact * 0.002) *
    Math.max(0.3, 1 - Math.max(0, outsideBy(flight.spot)) * 0.95);
  const late = swing.at - flight.arrives;
  // The simple bat reaches just below the intended spot on its upward path.
  // Use the same offset for a miss, a tip, a foul and a ball put in play.
  const loft = powerLoft(by);
  const aimY = swing.aim.y - loft * 0.008;
  const under = (flight.spot.y - aimY) / (ROOM.y * room);
  const beside = (swing.aim.x - flight.spot.x) / (ROOM.x * room);
  const off = late / (ROOM.at * room);
  // Put this way round, a number that isn't one is a miss and never a ball with no speed.
  const miss = hypot(under, hypot(beside, off));
  if (!(miss <= TIP)) return { hit: "miss" };
  if (miss > 1)
    return {
      hit: "tip",
      deflection: { speed: keep(flight.speed * 0.8, 2), angle: -5, spray: 180 },
    };
  // Only a piece of it.
  if (Math.abs(under) > 0.7) return { hit: "foul" };

  const pull = side === "R" ? -1 : 1;
  // Early is pulled, late goes the other way. An inside pitch is met farther out in front.
  const turned = pull * (-late * TURN + 5 + flight.spot.x * pull * 6) + dice.normal("spray") * 8;
  // A bat over the ball drives it down, a bat under it lifts it.
  const turnsBy = under < 0 ? DOWN : UP + 44 * under;
  const angle = 15 + under * turnsBy + dice.normal("angle") * 8;
  // The hardest balls leave the bat on a line, a little lower than the one it meets squarely.
  // A rising bat meets a higher line drive squarely. Move the point of best
  // contact along the same angle curve, so topping the ball costs more speed.
  const square = under + LOW - loft / DOWN;
  const flush = 1 - 1.05 * square * square - 0.3 * beside * beside - 0.35 * off * off;
  const speed = clamp(
    17.9 +
      (27 + PACE.gives * (flight.speed - PACE.usual)) * flush +
      batter.power * 0.12 +
      style.drive +
      cut.drive -
      (flight.kind === "sinker" ? JAMS : 0) +
      dice.normal("exit") * 5.6,
    12,
    53,
  );
  if (angle > 72 || angle < -60) return { hit: "foul" };
  // Fair balls bunch toward the middle of the field, and grounders and hard hit flies are pulled.
  // What is foul stays as foul as it was.
  const fair = Math.min(1, Math.abs(turned) / 45);
  const onTop = clamp(-under * 3, 0, 1);
  const hard = clamp((speed - 38) / 8, 0, 1) * (1 - onTop);
  const spray =
    turned * (MIDDLE + (1 - MIDDLE) * fair) +
    pull * (PULLED.any + PULLED.onTop * onTop + PULLED.hard * hard) * (1 - fair * fair);
  // High enough and near enough to be caught, or just a foul.
  const beyond = Math.abs(spray) > 45;
  if (beyond && (angle < 25 || Math.abs(spray) > 100)) return { hit: "foul" };
  return {
    hit: "ball",
    launch: { speed: keep(speed, 2), angle: keep(angle, 2), spray: keep(spray, 2) },
  };
};

export const buntAt = (flight: PitchFlight, batter: Ratings, dice: Dice): SwingResult => {
  const reach = hypot(flight.spot.x, flight.spot.y);
  const roll = dice.chance("bunt") + Math.max(0, reach - 1) * 0.4 - batter.contact * 0.005;
  if (roll > 0.92) return { hit: "miss" };
  if (roll > 0.68) {
    // Half of them come off the top of the bat and go back, the others trickle foul.
    const speed = keep(9 + dice.chance("exit") * 6, 2);
    const turn = (dice.chance("spray") - 0.5) * 60;
    const back = roll > 0.8;
    const spray = back ? 180 * Math.sign(turn || 1) - turn : turn + 50 * Math.sign(turn || 1);
    return { hit: "foul", deflection: { speed, angle: back ? 40 : -15, spray: keep(spray, 2) } };
  }
  return {
    hit: "ball",
    launch: {
      speed: keep(11 + dice.normal("exit") * 2, 2),
      angle: roll > 0.62 ? 50 : -20,
      spray: dice.chance("spray") < 0.5 ? -32 : 32,
    },
  };
};
