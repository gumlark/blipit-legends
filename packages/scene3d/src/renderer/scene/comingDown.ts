import type { Vec3 } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import { flightSpanAt } from "../../timeline/flightSpan";
import { sampleSpareBall } from "../../timeline/sampling";
import type { PlayScript } from "../../timeline/types";
import { handsNear } from "../ballpark/stands";

/** Balls that come to rest this high up are in the seats, the batter's eye or the screen. */
const OFF_THE_GROUND = 1;
/** Give a slow frame a chance to see a foul revealed right as it lands. */
const ARRIVAL = 0.2;

// The same endpoint is sampled on every frame. Only check the seating map once per endpoint.
const seats = new WeakMap<Vec3, boolean>();
const inSeats = (at: Vec3): boolean => {
  if (at[1] <= OFF_THE_GROUND) return false;
  const known = seats.get(at);
  if (known !== undefined) return known;
  const seat = handsNear(at[0], at[2]);
  const found = seat !== null && seat.every((v, k) => v === at[k]);
  seats.set(at, found);
  return found;
};

/**
 * A hit ball in the air that nobody on the field will get, with the seconds of play it has left.
 * Says nothing before the audience may know that, or the fans would give a home run away.
 */
export const comingDown = (
  { ball, revealAt }: Pick<PlayScript, "ball" | "revealAt">,
  time: number,
): { at: Vec3; seconds: number } | null => {
  if (time < revealAt) return null;
  const arc = flightSpanAt(ball, time);
  if (arc) {
    // Older home runs have a second, cosmetic flight below the stands. Aim for the
    // actual seat at the end of the first flight, never the underground endpoint.
    const drop = arc.next?.kind === "flight" && arc.next.to[1] < 0 && inSeats(arc.to);
    if (!drop && (arc.next?.kind !== "dead" || arc.to[1] < 0)) return null;
    return { at: arc.to, seconds: arc.t1 - time };
  }
  // A recorded foul can still be caught until the flight ends. Acknowledge a seat
  // landing then, without announcing it early or starting a chase on a late seek.
  if (time - revealAt > ARRIVAL) return null;
  const i = ball.findLastIndex(({ t0 }) => t0 <= time);
  const end = ball[i];
  if (
    end?.kind !== "dead" ||
    time - end.t0 > ARRIVAL ||
    ball[i - 1]?.kind !== "flight" ||
    !inSeats(end.at)
  )
    return null;
  return { at: end.at, seconds: 0 };
};

/** The ball has come down among people or behind something, so it should not hang in the air. */
export const outOfSight = ({ ball }: Pick<PlayScript, "ball">, time: number): boolean => {
  const last = ball.findLast(({ t0 }) => t0 <= time);
  if (last?.kind !== "dead") return false;
  const [x, y, z] = last.at;
  // On the grass behind center field it lies there for everybody to see.
  return y - groundHeight(x, z) > OFF_THE_GROUND;
};

/** Where a spare ball is to be seen. One that came down among people doesn't show up there again. */
export const spareBallSeen = (script: PlayScript, n: number, time: number): Vec3 | null =>
  outOfSight({ ball: script.spareBalls[n] ?? [] }, time) ? null : sampleSpareBall(script, n, time);
