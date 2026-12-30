import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { travel } from "@blipit/broadcast/timeline/route";
import { BASKET, basketSpot, LEFT_LYING } from "@blipit/scene3d/field/ballBasket";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { RUBBER } from "@blipit/scene3d/field/geometry";
import { openSide } from "@blipit/scene3d/field/practiceNets";
import { BLEND_SECONDS, getMotionInfo } from "@blipit/scene3d/motion";
import { marksOf } from "@blipit/scene3d/timeline/ballSoil";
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
import { comesOut, goesOnWith, isFull, joined, poursThem, startsAt } from "./bucketCoach";
import { isBackAt } from "./knocksAway";
import { armOf, type LivePitch } from "./livePitch";
import { outOfBigNet } from "./outOfBigNet";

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
  /** The coach pours more balls in before that. Until then the camera is on him. */
  pours: boolean;
  /** He has only just come out, with a full bucket. */
  isNewBucket: boolean;
}

/** Seconds before the ball leaves the hand. */
const TAKES = 2.35;
const SETS = 2.1;
const IN_GLOVE = 1.95;
/** What is shown of the first pitcher before his first ball comes. */
const WINDUP = 2;
const STANDS_IN = 2.7;
/** With the bat up for only so long he can still hit, after he got hit by the last one. */
const STANDS_READY = 1.2;
/** Seconds until he has walked back up the mound and has the ball, and before that. */
const STEPS_BACK = 1.6;
const PAUSES = 0.1;
/** Seconds that a hand needs into the basket and out again, each. */
const REACHES = 0.22;
/** Seconds from when the bucket is out of his way until the pitcher has a ball. */
const REACHES_IN = 0.4;
/** With so few balls left the coach comes out with more, to be there in time. */
const COMES_OUT = 2;
/** Seconds that somebody new is seen before he has the ball. */
const APPEARS = 0.5;
/** Metres from the rim down to where his hand closes on one of the topmost balls. */
const DIPS = 0.12;
/** Seconds that he bends over to the basket before he has the ball. */
const BENDS = getMotionInfo("pitch_basket").markers.touch!;
/**
 * How far into standing he is when he bends over, in seconds. People sway as they stand, and from
 * here the hand goes well inside the wire.
 */
const SWAYS = 5;
/** How far the pitcher turns to the basket, which is then at his throwing hand. */
const TURNS = 1.15;
/** Farthest that he turns away from the plate as he walks, and after which part of the way. */
const AWAY = { yaw: 2.3, by: 0.55 } as const;
/** With the ball he turns back to the plate, from so long after he took it until so long before the release. */
const TURNS_BACK = { after: 0.05, until: 1.7 } as const;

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
  const between = <T extends { t: number }>(keys: T[], from: number, to: number) =>
    keys.filter(({ t }) => t <= to && t > from).map((key) => ({ ...key, t: on(key.t) }));
  const until = <T extends { t: number }>(keys: T[]) => between(keys, time - 3, time);
  const { at, yaw } = sampleRoot(track, time);
  const { at: was, yaw: faced } = sampleRoot(track, time - 3);
  const first = { at: was, yaw: faced };
  return {
    here: { t: begins + stays, at, yaw },
    // Where it began too: a step at the very first key would not be seen as one.
    path: [{ ...first, t: begins - left + time - 3 }, ...until(track.path)],
    /** Where he still goes by himself. */
    goes: between(track.path, time, time + ahead),
    segments: track.segments
      .filter(({ t0, t1 }) => t0 < time + ahead && t1 > time - 3)
      .map((segment) => ({ ...segment, t0: on(segment.t0), t1: on(segment.t1) })),
    reaches: until(track.reaches),
    ballInHand: (track.ballInHand ?? [])
      .filter(([from]) => from < time)
      .map(([from, to, grip]) => [on(from), Math.min(on(to), begins + stays), grip] as const),
    ballInGlove: (track.ballInGlove ?? [])
      .filter(([from]) => from < time)
      .map(([from, to]) => [on(from), Math.min(on(to), begins + stays)] as const),
  };
};

/** One movement after another: each lasts until the next one starts. */
const inTurn = (segments: ActorSegment[]): ActorSegment[] =>
  segments.map((segment, i) => ({
    ...segment,
    t1: Math.min(segment.t1, segments[i + 1]?.t0 ?? Infinity),
  }));

const smooth = (k: number): number => k * k * (3 - 2 * k);
/** How far he is turned to the side of the basket, a share of the way back up the mound. */
const turnedAt = (share: number): number =>
  share < AWAY.by
    ? AWAY.yaw * smooth(share / AWAY.by)
    : AWAY.yaw + (TURNS - AWAY.yaw) * smooth((share - AWAY.by) / (1 - AWAY.by));

/** Back up the mound at a walk. He turns to the side of the basket, and ends up facing it. */
const walksBack = (from: PathKey, { until, side }: { until: number; side: 1 | -1 }): PathKey[] => {
  const { keys } = travel([from.at, RUBBER], { t0: from.t, t1: until }) ?? { keys: [] };
  const faced = from.yaw ?? 0;
  const yawAt = (share: number) => faced * (1 - smooth(share)) + side * turnedAt(share);
  return [
    ...keys.map(({ t, at }) => ({ t, at, yaw: yawAt((t - from.t) / (until - from.t)) })),
    { t: until, at: RUBBER, yaw: side * TURNS },
  ];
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
  const side = openSide(arm);
  const { params } = next.segments[0]!;
  const takes = release - TAKES;
  const bends = takes - BENDS;
  const [x, y, z] = basketSpot(arm);
  const reach = { t: takes, hand: "throwing", target: [x, y + BASKET.rim - DIPS, z] as Vec3, ease: REACHES } as const; // prettier-ignore
  const from = last?.here;
  // With an empty basket he is there long before the ball. However long that is, he stands the same
  // way when he bends over.
  const arrives = from ? Math.min(bends, from.t + STEPS_BACK - BENDS) : begins;
  const still = { offset: 0, params } as const;
  const set = next.segments.findLast(({ motion }) => motion === "pitch_set");
  const later = next.segments.filter(({ t0 }) => t0 > release - SETS);
  // A throw worked out from its forces is aimed by which way he stands.
  const faces = next.forced ? sampleRoot(next, release).yaw : 0;
  const isBack = release - TURNS_BACK.until;
  return {
    ...next,
    path: [
      ...(last && from ? [...last.path, from, ...walksBack(from, { until: arrives, side })] : []),
      { t: arrives, at: RUBBER, yaw: side * TURNS },
      { t: takes + TURNS_BACK.after, at: RUBBER, yaw: side * TURNS },
      { t: isBack, at: RUBBER, yaw: faces },
      ...next.path.filter(({ t }) => t > isBack),
    ],
    segments: inTurn([
      ...(last?.segments ?? []),
      ...(from ? [{ ...still, motion: "walk", t0: from.t, t1: arrives } as const] : []),
      ...(bends - arrives > 1e-3 ? [{ ...still, motion: "stand", offset: SWAYS + arrives - bends, t0: arrives, t1: bends } as const] : []), // prettier-ignore
      { ...still, motion: "pitch_basket", t0: bends, t1: release - SETS },
      ...(set ? [{ ...set, t0: release - SETS }] : []),
      ...later,
    ]),
    reaches: [...(last?.reaches ?? []), reach, ...next.reaches.filter(({ t }) => t > takes)],
    ballInHand: [
      ...(last?.ballInHand ?? []),
      [takes, release - IN_GLOVE],
      ...(next.ballInHand ?? []).filter(([, to]) => to > release - IN_GLOVE),
    ],
    ballInGlove: [
      ...(last?.ballInGlove ?? []),
      ...(next.ballInGlove ?? [])
        .filter(([, to]) => to > release - IN_GLOVE)
        .map(([from, to]) => [Math.max(from, release - IN_GLOVE), to] as const),
    ],
  };
};

/** Somebody who swung comes back up and rests the bat on the shoulder. Others keep it up. */
const hasSwung = ({ segments }: ActorTrack, time: number): boolean =>
  segments.findLast(({ t0 }) => t0 < time)?.motion !== "bat_take";

/** Seconds that somebody who got hit still needs to get back into the box. */
const shakenFor = (track: ActorTrack, time: number): number =>
  Math.max(0, (isBackAt(track) ?? time) - time);

/**
 * The hitter, who stays in the box from one pitch to the next. The game has everybody walk up and dig
 * in before a pitch, some of them later than others. Nothing of that is taken over, not even where
 * they are by then: only where they stand when the ball comes.
 */
const batterAgain = (
  next: ActorTrack,
  { before, begins, left, release }: { before: ActorTrack | null; begins: number; left: number; release: number }, // prettier-ignore
): ActorTrack => {
  const shaken = before ? shakenFor(before, left) : 0;
  const ready = before ? Math.max(begins + shaken, release - STANDS_IN) : begins;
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
      ...(last ? [...last.path, last.here, ...last.goes] : []),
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
  // It keeps the dirt and the scuffs that it has by then.
  const marks = marksOf(ball, t0);
  const cut: Loose = first.kind === "dead" ? { ...first, t0, turned, ...marks } : { ...first, t0, turned, ...marks, from: sampleBall({ ...script, ball }, t0)! }; // prettier-ignore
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
  { left, begins, takes, isKnocked }: { left: LeftAt; begins: number; takes: number; isKnocked: boolean }, // prettier-ignore
): { ball: BallSegment[]; spareBalls: BallSegment[][] } => {
  const { script: was, time } = left;
  const later = begins - time;
  // Whoever still had to knock it away is gone, and so is the ball.
  const isGone = !isKnocked && was.actors.some((track) => shakenFor(track, time) > 0);
  const last = isGone ? [] : goesOnBy(looseFrom(was, was.ball, time), later);
  const lies = isGone ? [] : goesOnBy(looseFrom(was, was.ball, takes - later), later);
  const lying = was.spareBalls.map((ball) => goesOnBy(looseFrom(was, ball, time), later));
  // With no room left, the oldest one makes way.
  const oldest = lying.length < LEFT_LYING ? [] : lying.shift()!;
  const inGlove = release - IN_GLOVE;
  const next = script.ball.filter(({ t1 }) => t1 > inGlove);
  const here = isGone ? null : sampleBall({ ...was, ball: lies }, takes);
  return {
    ball: [
      ...last.filter(({ t0 }) => t0 < takes),
      // Nobody picks it up, so it isn't drawn to fit a hand.
      ...(here ? [{ t0: takes, t1: takes, kind: "dead", at: here } as const] : []),
      {
        t0: isGone ? begins : takes,
        t1: inGlove,
        kind: "held",
        by: "P",
        hand: "throwing",
        soil: 0,
      },
      ...next.map((segment, i) => (i === 0 ? { ...segment, t0: inGlove } : segment)),
    ],
    spareBalls: isGone
      ? [...(oldest.length ? [oldest] : []), ...lying]
      : [...lying, [...oldest.filter(({ t0 }) => t0 < takes), ...lies]],
  };
};

/** What is still to be heard of the last ball, such as its last hops. */
const stillHeard = (left: LeftAt, begins: number): Cue[] =>
  left.script.cues
    .filter((cue) => cue.kind === "sound" && cue.t > left.time)
    .map((cue) => ({ ...cue, t: cue.t + begins - left.time }));

/** The coach with the bucket at the start of the next pitch, by a clock that starts then. */
const coachNow = (script: PlayScript, { left, balls }: { left: LeftAt; balls: number }) => {
  const arm = armOf(script);
  const last = goesOnWith(left, 0);
  // Another pitcher may have his basket on the other side, with another coach.
  const isHere = last !== null && armOf(left.script) === arm && isFull(last);
  if (balls === 0) {
    const { track, poured } = poursThem(script, arm, isHere ? last : null);
    return { coach: isHere ? joined(last, track) : track, poured, isNewBucket: !isHere };
  }
  if (balls <= COMES_OUT && !isHere) return { coach: comesOut(script, arm, 0), poured: 0, isNewBucket: true }; // prettier-ignore
  return { coach: last, poured: 0, isNewBucket: false };
};

/**
 * The next pitch as it goes on from the last one: the pitcher walks back up the mound and takes a
 * ball out of the basket, and the hitter gets ready again. Another pitcher is there already.
 * With no `balls` in the basket he waits until the coach has poured him more, who comes out of the
 * dugout while the last one is thrown.
 */
export const followOn = (
  pitch: LivePitch,
  before: LeftAt | null,
  balls: number = Infinity,
): Follows => {
  const left = before && { ...before, script: outOfBigNet(before.script) };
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
        ? // There from the start, in case somebody has the first pitch wait.
          batterAgain(track, { before: null, begins: 0, left: 0, release })
        : track,
    );
    return {
      pitch: { ...pitch, script: { ...script, actors } },
      begins,
      takes: 0,
      pours: false,
      isNewBucket: false,
    };
  }
  const walks = isSamePitcher ? STEPS_BACK + pauses : 0;
  const { coach, poured, isNewBucket } = coachNow(script, { left, balls });
  const batter = sameAs("batter");
  // The pitcher waits for him.
  const shaken = batter ? shakenFor(batter, left.time) + STANDS_READY - TAKES : 0;
  const begins = takes - Math.max(walks, poured + REACHES_IN, APPEARS, shaken);
  const actors = script.actors.map((track) => {
    if (track.role === "P") {
      const last = pitcher && endOf(pitcher, { left: left.time, begins, stays: pauses });
      return pitcherAgain(track, { last, begins, release });
    }
    if (track.role !== "batter") return track;
    return batterAgain(track, { before: batter, begins, left: left.time, release });
  });
  // The coach may need so long that this begins before the play does.
  const seen = actors.map((track) =>
    track.visible[0] > 0 ? track : { ...track, visible: [begins, track.visible[1]] as const },
  );
  const onField = ballsFrom(pitch, { left, begins, takes, isKnocked: batter !== null });
  const withCoach = coach
    ? [...seen.filter(({ role }) => role !== coach.role), startsAt(coach, begins)]
    : seen;
  const cues = [...stillHeard(left, begins), ...script.cues];
  return { pitch: { ...pitch, script: { ...script, ...onField, actors: withCoach, cues } }, begins, takes, pours: poured > 0, isNewBucket }; // prettier-ignore
};
