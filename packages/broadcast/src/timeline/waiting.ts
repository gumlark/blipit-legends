import type { IdleKind } from "@blipit/scene3d/motion";
import { getMotionInfo, planIdle } from "@blipit/scene3d/motion";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { cosmeticFor, personOf } from "@blipit/scene3d/timeline/cosmetic";
import { isMask } from "@blipit/scene3d/timeline/headgear";
import type { ActorRole, ActorSegment, ActorTrack, Shot } from "@blipit/scene3d/timeline/types";

/** Turns standing around into what ballplayers do while they stand around. */

export type Span = readonly [from: number, to: number];

/** Shorter waits than this are only ever a breath between two movements. */
const WORTH_FILLING = 1.6;

const kindFor = (role: ActorRole): IdleKind => {
  if (role === "P") return "pitcher";
  if (role === "LF" || role === "CF" || role === "RF") return "outfielder";
  if (role === "ump_plate") return "umpire_plate";
  if (role.startsWith("ump_")) return "umpire_base";
  if (role.startsWith("coach_") || role.startsWith("crew_")) return "coach";
  if (role.startsWith("bench_") || role.startsWith("pen_")) return "dugout";
  if (["C", "1B", "2B", "3B", "SS"].includes(role)) return "infielder";
  return "runner";
};

/** What someone holding a bat does instead: the bat rests on a shoulder, never in the hip. */
const withBat = (role: ActorRole): IdleKind => (role === "on_deck" ? "on_deck" : "batter");

/** Cuts a segment at a time without changing what is seen on either side of the cut. */
const split = (segment: ActorSegment, t: number): ActorSegment[] =>
  t <= segment.t0 || t >= segment.t1
    ? [segment]
    : [
        { ...segment, t1: t },
        { ...segment, t0: t, offset: segment.offset + (t - segment.t0) },
      ];

/** Motions someone falls back on when there is nothing to do. */
const RESTING = new Set<MotionName>(["stand", "bat_rest", "sit_bench", "rail_lean"]);
const kindOf = ({ role, equipment }: ActorTrack, { motion }: ActorSegment): IdleKind => {
  if (motion === "sit_bench") return "bench";
  if (motion === "rail_lean") return "rail";
  if (role === "C" && isMask(equipment.head)) return "masked";
  return motion === "bat_rest" ? withBat(role) : kindFor(role);
};

const fill = (
  track: ActorTrack,
  segment: ActorSegment,
  { seed, ...options }: { seed: string; seenAt: readonly number[]; worn: number },
): ActorSegment[] => {
  const who = personOf(track);
  const wait = `${who}:${seed}:${segment.t0.toFixed(1)}`;
  const plan = planIdle(kindOf(track, segment), wait, segment.t0, segment.t1, { who, ...options });
  return plan.map(({ motion, t0, t1, offset, style }) => ({
    motion,
    t0,
    t1,
    offset,
    params: { ...segment.params, style },
  }));
};

/** A picture has settled on someone this long after the cut to them. */
const SETTLED = 1;

/** Seconds after a mask is on until that arm is down again. */
const PUTS_ON = 1.5;

interface Wait {
  quiet: readonly Span[];
  seed: string;
  duration: number;
  /** Pictures planned for this play: people are up to something when the camera finds them. */
  shots?: readonly Shot[];
  /** How worn out the pitcher is, 0 to 1. */
  worn?: number;
}

/**
 * `quiet` are the times nothing is at stake: before the pitcher comes set and once the play is
 * over. While the ball is live, whoever stands still is watching it.
 */
export const fillWaits = (
  track: ActorTrack,
  { quiet, seed, duration, shots = [], worn = 0 }: Wait,
): ActorTrack => {
  const seenAt = shots.filter(({ subject }) => subject === track.role).map(({ t }) => t + SETTLED);
  const batUntil = track.equipment.batUntil ?? -1;
  // An umpire with his mask in his hand has no hand free for his clicker.
  const { hand, on = Infinity } = track.headgear ?? {};
  const carried = hand ? on + PUTS_ON : 0;
  const segments = track.segments
    // A returning batter can release the bat during a continuous run.
    // Splitting it here makes the two halves plan each other's footfalls.
    .flatMap((segment) =>
      track.role === "batter" && segment.motion === "run" ? [segment] : split(segment, batUntil),
    )
    .map((segment): ActorSegment => {
      if (segment.t0 >= batUntil) return segment;
      if (segment.motion === "stand") return { ...segment, motion: "bat_rest", offset: 0 };
      return segment.motion === "walk" ? { ...segment, motion: "bat_walk" } : segment;
    })
    .flatMap((segment) => (carried ? split(segment, carried) : [segment]))
    .flatMap((segment) => {
      if (!RESTING.has(segment.motion) || segment.t0 < carried) return [segment];
      // Nothing is ever at stake on the bench.
      const atEase = segment.motion === "sit_bench" || segment.motion === "rail_lean";
      const edges = atEase ? [duration] : [...quiet.flat(), duration];
      const pieces = edges.reduce((parts, t) => parts.flatMap((p) => split(p, t)), [segment]);
      return pieces.flatMap((piece) => {
        const calm =
          (atEase && piece.t1 <= duration) ||
          quiet.some(([from, to]) => piece.t0 >= from - 1e-6 && piece.t1 <= to + 1e-6);
        return calm && piece.t1 - piece.t0 >= WORTH_FILLING
          ? fill(track, piece, { seed, seenAt, worn: track.role === "P" ? worn : 0 })
          : [piece];
      });
    });
  return { ...track, segments };
};

/** Besides the pitchers, one player in six wipes his forehead with his cap in his hand. */
const WIPES = 1 / 6;
const isWiper = (track: ActorTrack): boolean =>
  track.equipment.head === "cap" &&
  (track.role === "P" || cosmeticFor(`wipes:${personOf(track)}`).next() < WIPES);

/**
 * Whoever wipes his forehead has the cap in his hand meanwhile. One person in a play at most, the
 * pitcher before anybody else, and nobody while another cap or helmet is off: each man without his
 * cap has to be built once more for the picture.
 */
export const wipeForehead = (tracks: readonly ActorTrack[]): ActorTrack[] => {
  const wipeOf = ({ segments }: ActorTrack) => segments.find(({ motion }) => motion === "cap_wipe");
  const wipers = tracks.some(({ headgear }) => headgear && !headgear.hand)
    ? []
    : tracks.filter((track) => isWiper(track) && wipeOf(track));
  const wiper = wipers.find(({ role }) => role === "P") ?? wipers[0];
  return tracks.map((track) => {
    const wipe = track === wiper ? wipeOf(track) : undefined;
    if (!wipeOf(track)) return track;
    const segments = track.segments.map(
      (segment): ActorSegment =>
        segment.motion === "cap_wipe" && segment !== wipe
          ? { ...segment, motion: "stand" }
          : segment,
    );
    if (!wipe) return { ...track, segments };
    const { touch = 0, release = 0 } = getMotionInfo("cap_wipe", wipe.params).markers;
    return { ...track, segments, headgear: { taken: wipe.t0 + touch, on: wipe.t0 + release } };
  });
};
