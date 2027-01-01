import type { Vec3 } from "../../../field/geometry";
import { type Seat, SEAT_WIDTH } from "../stands";
import { choose, pick } from "../variety";
import { type Reaction, SETTLE } from "./behavior";
import type { Clip, Moment } from "./clips";
import { hold } from "./clips";
import { ease } from "./hands";

/** Fans getting up for a ball that is about to land among them, and fighting over it afterwards. */

export interface Chaser {
  reaction: Reaction;
  /** Metres moved along the row, to this person's own left. */
  shift(time: number): number;
}

/** Everyone this close to where it lands takes part; beyond `GRABS` they only stand and look. */
const REACH = 3.4;
const GRABS = 1.9;
const HANDS = 1.5;
/** Fans can shuffle along their row, then lean an arm's length in any direction. */
const SHUFFLE = 1.3;
const ARM = 0.65;
const approach = (seconds: number): number => ease((seconds - SETTLE) / 0.9);
/** Seconds before it lands that the quickest are out of their seats. */
export const NOTICE = 1.9;
const CELEBRATION = 4.5;
const CHANGE = 0.34;

type Key = readonly [at: number, pose: string];

/** Eases through poses at set times after the news. */
const keyed = (keys: readonly Key[]): Clip => ({
  home: keys[0]![1],
  last: keys.at(-1)![1],
  standing: true,
  play: (_t, _tempo, news): Moment => {
    let i = 0;
    while (i < keys.length - 1 && news >= keys[i + 1]![0]) i++;
    const [, from] = keys[i]!;
    const next = keys[i + 1];
    if (!next) return hold(from);
    // Hold each pose, then change over quickly just before the next one is due.
    return { ...hold(from), to: next[1], mix: ease((news - next[0] + CHANGE) / CHANGE) };
  },
});

interface Fan {
  i: number;
  seat: Seat;
  metres: number;
  /** Metres to the ball along the row, positive to their own left. */
  aside: number;
}

interface Landing {
  spot: Vec3;
  /** On the same clock as `starts`. */
  lands: number;
  /** When the first of them get up. */
  starts: number;
  seed: number;
  /** Leaves out some people altogether. */
  mayJoin?: (seat: Seat, i: number) => boolean;
}

/** What each person near a landing ball does, by their number. */
export const planScramble = (
  people: readonly { seat: Seat }[],
  { spot, lands, starts: at, seed, mayJoin }: Landing,
): Map<number, Chaser> => {
  const [x, y, z] = spot;
  const nearby: Seat[] = [];
  const fans: Fan[] = [];
  people.forEach(({ seat }, i) => {
    const dx = x - seat.x;
    const dz = z - seat.z;
    if (Math.abs(dx) > REACH || Math.abs(dz) > REACH) return;
    const metres = Math.hypot(dx, dz);
    if (metres > REACH || Math.abs(seat.y + HANDS - y) > 2) return;
    nearby.push(seat);
    if (mayJoin && !mayJoin(seat, i)) return;
    fans.push({ i, seat, metres, aside: dx * Math.cos(seat.yaw) - dz * Math.sin(seat.yaw) });
  });
  fans.sort((a, b) => a.metres - b.metres);

  const land = lands - at;
  const p = (channel: number): number => pick(seed, Math.round(x * 100), channel);
  // Never give a souvenir to a bystander across a row, on another tier or too
  // far down the line. Empty seats can leave the ball without a winner.
  const reaches = ({ metres, aside, seat }: Fan, progress: number): boolean => {
    if (metres > GRABS) return false;
    const across = metres * metres - aside * aside;
    const along = Math.abs(aside) - Math.min(SHUFFLE, Math.abs(aside)) * progress;
    const height = seat.y + HANDS - y;
    return across + along * along + height * height <= ARM * ARM;
  };
  // A stoop reaches about a metre forward, into the row below. Include
  // spectators who stay seated when checking the space in front.
  const roomToStoop = ({ seat }: Fan): boolean =>
    !nearby.some(
      (other) =>
        other.section === seat.section &&
        other.row === seat.row - 1 &&
        Math.abs(
          (other.x - seat.x) * Math.cos(seat.yaw) - (other.z - seat.z) * Math.sin(seat.yaw),
        ) < SEAT_WIDTH,
    );
  const recipient = fans.find((fan) => reaches(fan, 1));
  const delay = ({ i, metres }: Fan): number => pick(seed, i, 8) * 0.25 + metres * 0.08;
  const clean =
    recipient !== undefined &&
    land >= 0.7 &&
    reaches(recipient, approach(land - delay(recipient))) &&
    p(1) < 0.45;
  const loose = clean ? 0.15 : 1.5 + p(2) * 1.2;
  const back = lands + loose + 1.7;

  const plan = new Map<number, Chaser>();
  fans.forEach((fan, rank) => {
    const { i, metres, aside } = fan;
    const own = (channel: number): number => pick(seed, i, channel);
    // The farther away, the fewer bother to get up.
    const winner = recipient?.i === i;
    if (!winner && metres > GRABS && own(10) > 0.75 * (1 - (metres - GRABS) / (REACH - GRABS)))
      return;
    const up = reaches(fan, 1) ? "clap_high_open" : "stand";
    // A late warning can leave the first stoop in the past by the time this fan is up.
    const lag = delay(fan);
    const first = lag + SETTLE + CHANGE;
    const keys: Key[] = [[0, up]];
    // Two adjacent stoops overlap even at normal seat spacing.
    if (!clean && winner && reaches(fan, 0) && roomToStoop(fan)) {
      const dive = Math.max(first, land + 0.3 + own(3) * 0.3);
      for (let k = 0; dive + k * 0.55 < land + loose; k++)
        keys.push([dive + k * 0.55, (k + rank) % 2 ? "stoop_right" : "stoop_left"]);
    }
    const seconds = land + loose + (winner ? CELEBRATION : 2.4 + own(7) * 3.2);

    const settled = Math.max(first, land + loose + 0.35 + (winner ? 0 : own(4) * 0.5));
    if (winner) keys.push([settled, "ball_up"]);
    else if (own(5) < 0.5) {
      for (let k = 0; k < 9; k++)
        keys.push([settled + k * 0.36, k % 2 ? "stand_clap_shut" : "stand_clap_open"]);
    } else {
      const sorry = choose(["palms_out", "hands_on_head", "stand_hips", "stand_folded", "stand"], own(6)); // prettier-ignore
      keys.push([settled, sorry], [settled + 1 + own(9) * 1.5, "stand"]);
    }

    // Only cross empty seats for a ball beyond reach. Everyone else
    // keeps their footing instead of sliding into the person beside them.
    const by =
      winner && !reaches(fan, 0) ? Math.sign(aside) * Math.min(SHUFFLE, Math.abs(aside)) : 0;
    plan.set(i, {
      reaction: {
        kind: "scramble",
        at,
        intensity: 1,
        favors: null,
        // Whatever they would only begin on the way back down is left out.
        part: {
          clip: keyed(keys.filter(([due]) => due <= lag + seconds - SETTLE)),
          lag,
          seconds,
        },
      },
      shift: (time) => by * approach(time - at - lag) * (1 - ease(time - back)),
    });
  });
  return plan;
};
