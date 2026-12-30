import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { BASKET, basketSpot, LEFT_LYING } from "@blipit/scene3d/field/ballBasket";
import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { RUBBER } from "@blipit/scene3d/field/geometry";
import { openSide } from "@blipit/scene3d/field/practiceNets";
import { BLEND_SECONDS, getMotionExit, getMotionInfo } from "@blipit/scene3d/motion";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { sampleBall, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type {
  ActorRole,
  ActorSegment,
  ActorTrack,
  BallSegment,
  Cue,
  PathKey,
} from "@blipit/scene3d/timeline/types";

import { sideOf } from "./battingView";
import { REFILL_SECONDS, throwsMore, type Toss } from "./catcherThrows";
import type { LivePitch } from "./livePitch";

/** Where the last pitch was left, for the next one to go on from. */
export interface LeftAt {
  script: PlayScript;
  time: number;
}

export interface Follows {
  pitch: LivePitch;
  /** Where its picture starts. */
  begins: number;
  /** When the pitcher has the next ball. */
  takes: number;
  /** The balls that the catcher throws in before that, a handful at a time. */
  tosses: Toss[];
}

/** Seconds before the ball leaves the hand. */
const TAKES = 2.35;
const SETS = 2.1;
const IN_GLOVE = 1.95;
/** What is shown of the first pitcher before his first ball comes. */
const WINDUP = 2;
const STANDS_IN = 2.7;
/** Seconds for the steps back up the mound, and before them. */
const STEPS_BACK = 1.6;
const PAUSES = 0.1;
/** Seconds that a hand needs into the basket and out again, each. */
const REACHES = 0.5;
/** How far the pitcher turns to the basket. */
const TURNS = 0.7;

const actorOf = ({ actors }: PlayScript, role: ActorRole) =>
  actors.find((track) => track.role === role);

/**
 * What somebody was doing, by the clock of the next pitch. Only the end of it is still needed, and
 * what comes within `ahead` seconds, for somebody who isn't done yet.
 */
const endOf = (
  track: ActorTrack,
  { left, begins, stays = 0, ahead = 0 }: { left: number; begins: number; stays?: number; ahead?: number }, // prettier-ignore
) => {
  // Rounded, so that the end of a movement and the step it leaves stay at the same moment.
  const on = (t: number) => (Math.abs(t) < 1e5 ? Math.round((t + begins - left) * 1e6) / 1e6 : t);
  const time = left + stays;
  const until = <T extends { t: number }>(keys: T[]) =>
    keys.filter(({ t }) => t <= time && t > time - 3).map((key) => ({ ...key, t: on(key.t) }));
  const { at, yaw } = sampleRoot(track, time);
  const { at: was, yaw: faced } = sampleRoot(track, time - 3);
  const first = { at: was, yaw: faced };
  return {
    here: { t: begins + stays, at, yaw },
    // Where it began too: a step at the very first key would not be seen as one.
    path: [{ ...first, t: begins - left + time - 3 }, ...until(track.path)],
    segments: track.segments
      .filter(({ t0, t1 }) => t0 < time + ahead && t1 > time - 3)
      .map((segment) => ({ ...segment, t0: on(segment.t0), t1: on(segment.t1) })),
    reaches: until(track.reaches),
    ballInHand: (track.ballInHand ?? [])
      .filter(([from]) => from < time)
      .map(([from, to, grip]) => [on(from), Math.min(on(to), begins + stays), grip] as const),
  };
};

/** One movement after another: each lasts until the next one starts. */
const inTurn = (segments: ActorSegment[]): ActorSegment[] =>
  segments.map((segment, i) => ({
    ...segment,
    t1: Math.min(segment.t1, segments[i + 1]?.t0 ?? Infinity),
  }));

/** Backward steps to a spot, facing the plate all the way. */
const stepsTo = (
  track: ActorTrack,
  { from, to, yaw }: { from: PathKey & { yaw: number }; to: GroundPoint; yaw: number },
): { segment: ActorSegment; path: PathKey[]; end: number } => {
  const scale = track.physique.height;
  const [dx, dz] = [to[0] - from.at[0], to[1] - from.at[1]];
  const [c, s] = [Math.cos(from.yaw), Math.sin(from.yaw)];
  const slide = {
    x: (dx * c - dz * s) / scale,
    z: (dx * s + dz * c) / scale,
    yaw: yaw - from.yaw,
    seconds: STEPS_BACK,
  };
  const params = { ...track.segments[0]!.params, slide };
  const end = from.t + getMotionInfo("field_shuffle", params).duration;
  // The body goes there within the movement, and only then the spot that it is counted from.
  const exit = getMotionExit("field_shuffle", params);
  const facing = yaw - exit.yaw;
  const [cs, sn] = [Math.cos(facing), Math.sin(facing)];
  const start: GroundPoint = [
    to[0] - (exit.x * cs + exit.z * sn) * scale,
    to[1] - (exit.z * cs - exit.x * sn) * scale,
  ];
  return {
    segment: { t0: from.t, t1: end, motion: "field_shuffle", offset: 0, params },
    path: [
      { t: from.t, at: start, yaw: facing },
      { t: end, at: start, yaw: facing },
      { t: end, at: to, yaw },
    ],
    end,
  };
};

/** Seconds that a change of feet and arms from one movement to the next takes. */
const CHANGES = 0.46;
export const isDelivery = ({ motion }: ActorSegment) =>
  motion === "pitch_windup" || motion === "pitch_stretch";

/**
 * Seconds until the pitcher may walk off. He finishes his follow-through first, for somebody who
 * taps early, and whatever he has just begun to turn to, or his arms would jump.
 */
const settlesIn = (segments: ActorSegment[], time: number): number =>
  segments.reduce((until, segment) => {
    const { t0, t1 } = segment;
    if (t0 >= until) return until;
    return Math.max(until, isDelivery(segment) ? t1 + BLEND_SECONDS : t0 + CHANGES);
  }, time + PAUSES) - time;

const pitcherAgain = (
  next: ActorTrack,
  { last, begins, release }: { last: ReturnType<typeof endOf> | null; begins: number; release: number }, // prettier-ignore
): ActorTrack => {
  const arm = next.throws;
  const toBasket = openSide(arm) * TURNS;
  const { params } = next.segments[0]!;
  const takes = release - TAKES;
  const [x, y, z] = basketSpot(arm);
  const reach = { t: takes, hand: "throwing", target: [x, y + BASKET.rim, z] as Vec3, ease: REACHES } as const; // prettier-ignore
  const from = last?.here;
  const back = from && stepsTo(next, { from, to: RUBBER, yaw: toBasket });
  const stand = { motion: "stand", offset: 0, params } as const;
  const set = next.segments.findLast(({ motion }) => motion === "pitch_set");
  const later = next.segments.filter(({ t0 }) => t0 > release - SETS);
  return {
    ...next,
    path: [
      ...(last && back ? [...last.path, last.here, ...back.path] : []),
      { t: back?.end ?? begins, at: RUBBER, yaw: toBasket },
      { t: takes + 0.1, at: RUBBER, yaw: toBasket },
      { t: release - IN_GLOVE + 0.1, at: RUBBER, yaw: 0 },
      ...next.path.filter(({ t }) => t > release - IN_GLOVE + 0.1),
    ],
    segments: inTurn([
      ...(last?.segments ?? []),
      ...(back ? [back.segment] : []),
      { ...stand, t0: back?.end ?? begins, t1: release - SETS },
      ...(set ? [{ ...set, t0: release - SETS }] : []),
      ...later,
    ]),
    reaches: [...(last?.reaches ?? []), reach, ...next.reaches.filter(({ t }) => t > takes)],
    ballInHand: [
      ...(last?.ballInHand ?? []),
      [takes, release - IN_GLOVE],
      ...(next.ballInHand ?? []).filter(([, to]) => to > release - IN_GLOVE),
    ],
  };
};

/** Somebody who swung comes back up and rests the bat on the shoulder. Others keep it up. */
const hasSwung = ({ segments }: ActorTrack, time: number): boolean =>
  segments.findLast(({ t0 }) => t0 < time)?.motion !== "bat_take";

/**
 * The hitter, who stays in the box from one pitch to the next. The game has everybody walk up and dig
 * in before a pitch, some of them later than others. Nothing of that is taken over, not even where
 * they are by then: only where they stand when the ball comes.
 */
const batterAgain = (
  next: ActorTrack,
  { before, begins, left, release }: { before: ActorTrack | null; begins: number; left: number; release: number }, // prettier-ignore
): ActorTrack => {
  const ready = before ? Math.max(begins, release - STANDS_IN) : begins;
  const swung = before !== null && hasSwung(before, left);
  const last = before && endOf(before, { left, begins, ahead: swung ? ready - begins : 0 });
  const { at, yaw } = sampleRoot(next, release);
  const stance = next.segments.findLast(({ motion, t0 }) => motion === "bat_stance" && t0 < release)!; // prettier-ignore
  const from = Math.max(ready, stance.t0);
  // Who let the ball go has the bat up already.
  const gets = Math.min(ready, last?.segments.at(-1)?.t1 ?? ready);
  return {
    ...next,
    path: [
      ...(last ? [...last.path, last.here] : []),
      { t: ready, at, yaw },
      ...next.path.filter(({ t }) => t > release),
    ],
    segments: inTurn([
      ...(last?.segments ?? []),
      { ...stance, t0: Math.max(begins, gets) },
      ...next.segments.filter(({ t0 }) => t0 > from),
    ]),
    reaches: [...(last?.reaches ?? []), ...next.reaches.filter(({ t }) => t > from)],
  };
};

/** A ball that lies on the field does so until the end. */
const FOREVER = 1e6;

type Loose = Exclude<BallSegment, { kind: "held" }>;
const isLoose = (segment: BallSegment): segment is Loose => segment.kind !== "held";

/** A ball that nobody holds any more, as it is from `time` on. */
const looseFrom = (script: PlayScript, ball: BallSegment[], time: number): Loose[] => {
  const now = Math.max(
    0,
    ball.findLastIndex(({ t0 }) => t0 <= time),
  );
  const rest = ball.slice(now).filter(isLoose);
  const [first, ...others] = rest;
  if (!first) return [];
  const { turn: turned } = sampleBallTurn(script, ball, time);
  const t0 = Math.max(first.t0, time);
  // A flight and a roll that are cut in two go on just as they would have.
  const cut: Loose = first.kind === "dead" ? { ...first, t0, turned } : { ...first, t0, turned, from: sampleBall({ ...script, ball }, t0)! }; // prettier-ignore
  return [cut, ...others];
};

/** The same by the clock of the next pitch. Where a ball lies at the end, it stays. */
const goesOnBy = (ball: Loose[], later: number): Loose[] =>
  ball.map((segment, i) => ({
    ...segment,
    t0: segment.t0 + later,
    t1: i === ball.length - 1 && segment.kind === "dead" ? FOREVER : segment.t1 + later,
  }));

/**
 * The balls on the field. The last one flies and rolls on until it lies still. It is the game ball
 * until the pitcher `takes` the next one out of the basket, and from then on one of the spare ones.
 */
const ballsFrom = (
  { script, release }: LivePitch,
  { left, begins, takes }: { left: LeftAt; begins: number; takes: number },
): { ball: BallSegment[]; spareBalls: BallSegment[][] } => {
  const { script: was, time } = left;
  const later = begins - time;
  const last = goesOnBy(looseFrom(was, was.ball, time), later);
  const lies = goesOnBy(looseFrom(was, was.ball, takes - later), later);
  const lying = was.spareBalls.map((ball) => goesOnBy(looseFrom(was, ball, time), later));
  // With no room left, the oldest one makes way.
  const oldest = lying.length < LEFT_LYING ? [] : lying.shift()!;
  const inGlove = release - IN_GLOVE;
  const next = script.ball.filter(({ t1 }) => t1 > inGlove);
  const here = sampleBall({ ...was, ball: lies }, takes);
  return {
    ball: [
      ...last.filter(({ t0 }) => t0 < takes),
      // Nobody picks it up, so it isn't drawn to fit a hand.
      ...(here ? [{ t0: takes, t1: takes, kind: "dead", at: here } as const] : []),
      { t0: takes, t1: inGlove, kind: "held", by: "P", hand: "throwing" },
      ...next.map((segment, i) => (i === 0 ? { ...segment, t0: inGlove } : segment)),
    ],
    spareBalls: [...lying, [...oldest.filter(({ t0 }) => t0 < takes), ...lies]],
  };
};

/** What is still to be heard of the last ball, such as its last hops. */
const stillHeard = (left: LeftAt, begins: number): Cue[] =>
  left.script.cues
    .filter((cue) => cue.kind === "sound" && cue.t > left.time)
    .map((cue) => ({ ...cue, t: cue.t + begins - left.time }));

/**
 * The next pitch as it goes on from the last one: the pitcher steps back up the mound and takes a
 * ball out of the basket, and the hitter gets ready again. Another pitcher is there already.
 * With an empty basket he waits until the catcher has thrown him more.
 */
export const followOn = (pitch: LivePitch, left: LeftAt | null, isEmpty = false): Follows => {
  const { release, script } = pitch;
  const takes = release - TAKES;
  /** The same one on the last pitch, if it is the same one. */
  const sameAs = (role: ActorRole): ActorTrack | null => {
    const before = left && actorOf(left.script, role);
    const now = actorOf(script, role);
    if (!before || !now) return null;
    // Somebody who bats from both sides goes round to the other one for another arm.
    const isSame =
      before.playerId === now.playerId &&
      before.throws === now.throws &&
      sideOf(before) === sideOf(now);
    return isSame ? before : null;
  };
  const pitcher = sameAs("P");
  const isSamePitcher = pitcher !== null;
  const pauses = left ? settlesIn(actorOf(left.script, "P")?.segments ?? [], left.time) : PAUSES;
  // The first one of all has his ball already, so that nobody waits for the start.
  if (!left) {
    const begins = Math.max(0, release - WINDUP);
    const actors = script.actors.map((track) =>
      track.role === "batter"
        ? batterAgain(track, { before: null, begins, left: 0, release })
        : track,
    );
    return { pitch: { ...pitch, script: { ...script, actors } }, begins, takes: 0, tosses: [] };
  }
  const walks = isSamePitcher ? STEPS_BACK + pauses : 0;
  const begins = takes - Math.max(walks, isEmpty ? REFILL_SECONDS : 0, REACHES);
  const catcher = actorOf(script, "C");
  const refill = catcher && throwsMore(catcher, { last: actorOf(left.script, "C"), left: left.time, begins, isEmpty }); // prettier-ignore
  const actors = script.actors.map((track) => {
    if (track.role === "P") {
      const last = pitcher && endOf(pitcher, { left: left.time, begins, stays: pauses });
      return pitcherAgain(track, { last, begins, release });
    }
    if (track.role === "C") return refill!.track;
    if (track.role !== "batter") return track;
    return batterAgain(track, { before: sameAs("batter"), begins, left: left.time, release });
  });
  const balls = ballsFrom(pitch, { left, begins, takes });
  const cues = [...stillHeard(left, begins), ...script.cues];
  return { pitch: { ...pitch, script: { ...script, ...balls, actors, cues } }, begins, takes, tosses: refill?.tosses ?? [] }; // prettier-ignore
};
