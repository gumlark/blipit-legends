import type {
  Bag,
  Ballpark,
  BallPath,
  Effort,
  FielderNow,
  FieldIntent,
  FieldSkid,
  FlyTouch,
  GloveMoment,
  GroundSpot,
  LivePlay,
  PlayerId,
  RunIntent,
  RunnerNow,
  Setup,
  ThrowTo,
  Weather,
  Why,
} from "../contract";
import { clamp, hypot } from "../math";
import { isOutfield, releaseTime, turnSpread, turnTime } from "../people";
import {
  alongLine,
  anyNear,
  BAG_AT,
  ballAt,
  type BatPhysics,
  beginSlide,
  bump,
  closingGlove,
  coverSecond,
  coverSpot,
  crossingFirst,
  distance,
  diveContact,
  drift,
  type Dropped,
  FIRST_TOUCH,
  fromRest,
  giveWay,
  gloveMargin,
  gloveMeets,
  groundFielder,
  headingOf,
  HOME,
  isFair,
  isOnBag,
  KNEE_SPEED,
  kneeThrow,
  KNOCKDOWN_TICKS,
  landingDrop,
  leaveFeet,
  LEG,
  lineBeside,
  loosePath,
  LUNGE_LASTS,
  lungeReach,
  moveSlide,
  moveToward,
  nextPace,
  offRunner,
  onRunnerBase,
  type OnTheMound,
  type OnTheRun,
  outOfGlove,
  planted,
  REACH,
  receiveFly,
  receiveThrow,
  roundBag,
  runnerPace,
  runnerSpot,
  SHAKEN,
  sidestep,
  skidFielder,
  slideAlong,
  stillProne,
  stopAtWall,
  stopsAt,
  strikesHim,
  struckHim,
  thrownPath,
  TICKS,
  trunkOf,
  TURN,
  wholeThrow,
} from "../physics";
import type { Dice } from "../random";
import { caughtFly, contested, forceAhead, forcedTo, outsNow, running } from "./live";
import { checkSteps, contacts, type FieldClock, fieldClock, reception } from "./timing";

/** Facts of a play that screens, records and the scorer read afterwards. */
export type PlayFact =
  | {
      type: "fielded";
      by: PlayerId;
      inAir: boolean;
      effort: Effort;
      skid?: FieldSkid;
      tick: number;
      touchTick?: number;
    }
  | {
      type: "misplayed";
      by: PlayerId;
      how: "drop" | "throw";
      effort: Effort;
      tick: number;
      touchTick?: number;
      skid?: FieldSkid;
      deflection?: BallPath;
      glove?: readonly GloveMoment[];
      untouched?: boolean;
    }
  | { type: "missed"; by: PlayerId; how: "dive" | "leap"; tick: number; skid?: FieldSkid }
  | {
      type: "chose";
      by: PlayerId;
      what: "advance" | "throw" | "dive" | "leap";
      why: Why;
      tick: number;
    }
  | { type: "threw"; by: PlayerId; to: ThrowTo; tick: number; path?: BallPath; fromKnees?: true }
  | { type: "struck"; runner: PlayerId; by: PlayerId; tick: number; path?: BallPath }
  | {
      type: "fell";
      who: PlayerId;
      by: PlayerId;
      tick: number;
      stands: number;
      push: GroundSpot;
      skid?: FieldSkid;
    }
  | { type: "touched"; runner: PlayerId; bag: Bag; tick: number }
  | { type: "out"; out: LivePlay["outs"][number] }
  | { type: "ballOver"; how: "fence" | "bounce" | "foul" | "outOfPlay"; tick: number }
  | { type: "stopped"; tick: number };

/** How sure each fielder's hands and throws are: chance of a mistake, by player. */
export interface Hands {
  umpires?: Setup["umpires"];
  physics?: BatPhysics;
  defenders?: Map<PlayerId, NonNullable<BatPhysics["body"]>>;
  runners?: Map<PlayerId, NonNullable<BatPhysics["body"]>>;
  /** Fixed for the whole play. Supplied by the physical engine. */
  weather?: Weather;
  heights?: Record<PlayerId, number>;
  /** Whose body is in the way of a ball hit back at him. */
  pitcher?: OnTheMound;
  drop: Record<PlayerId, number>;
  wild: Record<PlayerId, number>;
  /** How often a hard chance gets away: 1 for an average fielder, never when absent. */
  hard: Record<PlayerId, number>;
}

const supportOf = (hands: Hands, f: FielderNow) =>
  hands.defenders?.get(f.id) ?? hands.physics?.body;

/** Longest a play may last. Nothing should ever get here; it keeps a game from hanging. */
export const LONGEST = 30 * TICKS;

const outsIn = (play: LivePlay) => play.outsBefore + play.outs.length;

// A shoe can reach first partway through a stride. Move through the whole
// tick before solving collisions. The touch is still timed at the near edge.
const reachFirst = (clock: FieldClock, runner: RunnerNow, when: number, end: number) => {
  clock.arrivals.push({ runner, bag: 1, when, movingUntil: 1, returning: false });
  runner.along = Math.min(LEG, end);
};

const touch = (play: LivePlay, runner: RunnerNow, bag: Bag, facts: PlayFact[], when?: number) => {
  runner.touched = bag;
  if (when === undefined) {
    runner.along = bag * LEG;
    runner.pace *= TURN.keeps;
  } else if (!crossingFirst(runner)) {
    runner.along = bag * LEG;
    runner.pace = runner.sliding || bag === 4 ? 0 : roundBag(runner.pace, runner.quick);
    delete runner.sliding;
  }
  play.reached.push({ id: runner.id, bag, tick: play.tick });
  facts.push({ type: "touched", runner: runner.id, bag, tick: play.tick });
  if (bag === 4) {
    runner.done = "scored";
    // Keep public facts on the sample tick. The scorer also needs to know
    // whether this run preceded a non-force third out in the same sample.
    play.scored.push({
      id: runner.id,
      tick: when === undefined ? play.tick : play.tick - 1 + when,
    });
  }
};

/** Seconds on the ground after a dive or a leap: with the ball, and without it. */
const GETS_UP = { dive: { held: 1.1, missed: 1.7 }, leap: { held: 0.3, missed: 0.5 } };

/** Starts a dive or a leap, and ends one that came up empty. */
const lunge = (play: LivePlay, f: FielderNow, facts: PlayFact[], hands: Hands) => {
  const intent = play.intents[f.id] as FieldIntent | undefined;
  if (f.lunge) {
    if (play.tick < f.lunge.until) return;
    const { how } = f.lunge;
    land(play, f, "missed", hands.weather, supportOf(hands, f));
    facts.push({ type: "missed", by: f.id, how, tick: play.tick, ...(f.skid && { skid: f.skid }) });
  } else if (intent?.do === "dive" || intent?.do === "leap") {
    if (play.tick < f.busyUntil || play.ball.mode === "held" || f.skid) return;
    f.lunge = { how: intent.do, until: play.tick + Math.round(LUNGE_LASTS[intent.do] * TICKS) };
    if (hands.physics && intent.do === "dive") f.lunge.kind = leaveFeet(f, intent.to);
  }
};

/** An order to dive was for one dive. Anything ordered since then still stands. */
const endLunge = (play: LivePlay, f: FielderNow) => {
  f.lunge = null;
  const isLunge = (intent: { do: string } | undefined) =>
    intent?.do === "dive" || intent?.do === "leap";
  if (isLunge(play.control[f.id]?.intent)) delete play.control[f.id];
  if (isLunge(play.intents[f.id])) delete play.intents[f.id];
};

/** Back to the ground, and up again. */
const land = (
  play: LivePlay,
  f: FielderNow,
  how: "held" | "missed",
  weather?: Weather,
  body?: BatPhysics["body"],
) => {
  if (!f.lunge) return;
  if (f.lunge.kind) {
    f.skid = groundFielder(f, play.tick, weather, body);
    f.busyUntil = how === "held" ? f.skid.knees : f.skid.stand;
  } else {
    f.busyUntil = play.tick + Math.round(GETS_UP[f.lunge.how][how] * TICKS);
    [f.vx, f.vz] = [0, 0];
  }
  endLunge(play, f);
};

/** How hard it was to get to this ball: ordinary effort leaves a moment to spare. */
const effortOf = (play: LivePlay, f: FielderNow, inAir: boolean): Effort => {
  if (f.lunge) return f.lunge.how;
  const flatOut = fromRest((play.tick - f.busyUntil) / TICKS, f.speed);
  // Everyone hurries to a ball on the ground; only a long way there makes it hard.
  return f.ran > (inAir ? 3 : 5.5) && f.ran > 0.9 * flatOut ? "running" : "routine";
};

/** The rules let him go where the ball takes him, and everyone else has to keep clear. */
const playsBall = (play: LivePlay, f: FielderNow): boolean => {
  const intent = play.intents[f.id] as FieldIntent | undefined;
  return (
    intent?.do === "dive" ||
    (intent?.do === "go" && !!intent.ball) ||
    (play.ball.mode === "held" && play.ball.by === f.id)
  );
};

/** Metres that somebody who plays the ball still has to go. */
const toGo = (play: LivePlay, f: FielderNow): number => {
  const intent = play.intents[f.id] as FieldIntent | undefined;
  return intent?.do === "go" || intent?.do === "dive" ? distance([f.x, f.z], intent.to) : 0;
};

/** Metres a second below which somebody who plays the ball lets a runner by before he sets out. */
const SETS_OUT = 2.5;

/** Metres within which fielders look out for each other. */
const NEAR = 12;
/** Whom a fielder keeps clear of. Of two on the move, whoever is nearer to the ball goes first. */
const inHisWay = (
  play: LivePlay,
  f: FielderNow,
  runners: readonly OnTheRun[],
): readonly OnTheRun[] => {
  const isBusy = (o: FielderNow) => play.tick < o.busyUntil;
  const near: FielderNow[] = [];
  for (const o of play.fielders)
    if (o !== f && Math.abs(o.x - f.x) <= NEAR && Math.abs(o.z - f.z) <= NEAR) near.push(o);
  if (!near.length && !runners.length) return runners;
  const plays = playsBall(play, f);
  const own = plays ? toGo(play, f) : Infinity;
  const mates = near.filter((o) => {
    if (hypot(o.x - f.x, o.z - f.z) > NEAR) return false;
    // Whoever just stands there makes room for the one who plays the ball, not the other way round.
    if (isBusy(o) || (!plays && hypot(o.vx, o.vz) < 0.5)) return true;
    const his = playsBall(play, o) ? toGo(play, o) : Infinity;
    return his === own ? play.fielders.indexOf(o) < play.fielders.indexOf(f) : his < own;
  });
  const hasIt = play.ball.mode === "held" && play.ball.by === f.id;
  const keepsGoing = hasIt || (plays && hypot(f.vx, f.vz) > SETS_OUT);
  if (!mates.length) return keepsGoing ? [] : runners;
  return [
    ...(keepsGoing ? [] : runners),
    // Who can't run on, or doesn't mean to, only comes to a stop.
    ...mates.map(
      (o): OnTheRun =>
        isBusy(o) || play.intents[o.id]?.do === "hold"
          ? { at: stopsAt(o), velocity: [0, 0] }
          : { at: [o.x, o.z], velocity: [o.vx, o.vz] },
    ),
    ...(plays ? [] : mates).flatMap((o): OnTheRun[] => {
      const intent = play.intents[o.id] as FieldIntent | undefined;
      const isNear = intent?.do === "go" && intent.ball && toGo(play, o) < 3;
      return isNear ? [{ at: intent.to, velocity: [0, 0] }] : [];
    }),
  ];
};

/**
 * GUESS from fourteen collisions on film: by how many m/s a push changes the speed of somebody who has
 * to find his feet again, and of somebody who goes down.
 */
const [STAGGERS, KNOCKS_DOWN] = [1.5, 4];
/** Ticks for which the push of one collision lasts. */
const BLOW = 6;
/** GUESS from the same: seconds until he can play on after a push. */
const SHAKES = 0.3;

/** Nobody goes through anybody: those who touch push each other by their weight. */
const peopleMeet = (
  play: LivePlay,
  hands: Hands,
  runners: readonly RunnerNow[],
  before: ReadonlyMap<RunnerNow, number>,
  were: ReadonlyMap<PlayerId, GroundSpot>,
  facts: PlayFact[],
  clock?: FieldClock,
) => {
  if (!hands.physics?.jostle) return;
  const upright = play.fielders.filter((f) => !f.lunge && !f.skid);
  const onFoot = runners.filter(
    (r) => r.done === null && !r.slide && !r.sliding && r.down === undefined && r.along > 0.5,
  );
  const spots = [
    ...upright.map((f): GroundSpot => [f.x, f.z]),
    ...onFoot.map((r) => runnerSpot(r)),
  ];
  if (!anyNear(spots)) return;
  const average = trunkOf();
  const people = [
    ...upright.map((who) => ({ who, trunk: supportOf(hands, who)?.trunk ?? average })),
    ...onFoot.map((who) => {
      const arrival = clock?.arrivals.find((a) => a.runner === who);
      return {
        who,
        trunk: hands.runners?.get(who.id)?.trunk ?? average,
        before: before.get(who) ?? who.along,
        start: were.get(who.id),
        // A batter runs through first. Only actual stops cancel approach velocity.
        plantAt: arrival?.movingUntil === undefined ? arrival?.when : undefined,
      };
    }),
  ];
  // A shoe crossing the near edge of first has earned the base but the
  // runner is still moving. Only a plant stops the approach.
  const pushed = bump(hands.physics, people, (r) => isOnBag(r.along), hands.weather?.park);
  for (const { who, change, push, by } of pushed) {
    const last = who.pushed && who.pushed.tick >= play.tick - 2 ? who.pushed : null;
    const since = last?.since ?? play.tick;
    // Two who lean on each other for longer than a blow lasts stay on their feet.
    const isBlow = play.tick - since < BLOW;
    const more = isBlow ? change : 0;
    const all = (last?.change ?? 0) + more;
    const [x, z] = last?.push ?? [0, 0];
    const blow: GroundSpot = isBlow ? [x + push[0], z + push[1]] : [x, z];
    who.pushed = { since, tick: play.tick, change: all, push: blow };
    if (all < STAGGERS) continue;
    // One blow counts once, in the tick in which it gets that hard.
    const isNew = all - more < STAGGERS;
    const falls = all >= KNOCKS_DOWN && all - more < KNOCKS_DOWN;
    if ("along" in who) {
      if (falls && !(who.touched && onRunnerBase(who, who.touched, hands.physics)))
        who.down = play.tick + KNOCKDOWN_TICKS;
      if (!falls || !who.down) continue;
      facts.push({ type: "fell", who: who.id, by, tick: play.tick, stands: who.down, push: blow });
    } else {
      if (isNew) who.busyUntil = Math.max(who.busyUntil, play.tick + Math.round(SHAKES * TICKS));
      if (!falls) continue;
      const skid = groundFielder(who, play.tick, hands.weather, supportOf(hands, who));
      skid.stand = Math.max(skid.stand, play.tick + KNOCKDOWN_TICKS);
      who.skid = skid;
      who.busyUntil = skid.stand;
      const { stand: stands } = skid;
      facts.push({ type: "fell", who: who.id, by, tick: play.tick, stands, push: blow, skid });
    }
  }
};

/**
 * Where a runner is and which way he goes, for those who have to keep out of his way. Whoever nears a
 * base may turn there, so he is seen on the way to the next one too, as far from the corner as he is.
 */
const asSeen = (r: RunnerNow): OnTheRun[] => {
  const [ux, uz] = headingOf(r.along, r.pace < 0);
  const now: OnTheRun = { at: runnerSpot(r), velocity: [ux * r.pace, uz * r.pace] };
  const next = (Math.floor(r.along / LEG) + 1) as Bag;
  if (r.slide || r.pace < 2 || next > 3) return [now];
  const [vx, vz] = headingOf(next * LEG);
  const left = next * LEG - r.along;
  const corner = BAG_AT[next];
  return [
    now,
    { at: [corner[0] - vx * left, corner[1] - vz * left], velocity: [vx * r.pace, vz * r.pace] },
  ];
};

/** Metres from second base within which a runner on the move is about to get there, or just left. */
const NEARS_SECOND = 14;
/** On the infield side of second he would cross a runner's way. Until the runner is by, he waits. */
const crossingSecond = (f: FielderNow, runners: readonly OnTheRun[]): boolean =>
  f.z < BAG_AT[2][1] &&
  runners.some(
    ({ at, velocity }) =>
      hypot(velocity[0], velocity[1]) > 0.5 && distance(at, BAG_AT[2]) < NEARS_SECOND,
  );
const coversAt = (
  { ball }: LivePlay,
  f: FielderNow,
  bag: Bag,
  runners: readonly OnTheRun[],
): GroundSpot => {
  if (bag === 2 && ball.mode === "thrown" && ball.to === bag) {
    // Stay where the thrower aimed. With an older save he only knows
    // his current side of the base, never where a wild throw will end.
    return coverSecond(ball.behindSecond ?? f.z < BAG_AT[2][1]);
  }
  return coverSpot(bag, crossingSecond(f, runners) ? [f.x, f.z] : undefined);
};

const moveFielder = (
  play: LivePlay,
  f: FielderNow,
  runners: readonly OnTheRun[],
  weather?: Weather,
  body?: BatPhysics["body"],
) => {
  const park = weather?.park;
  if (f.skid) {
    if (play.tick < f.skid.stand) return skidFielder(f, weather);
    if (body && play.ball.mode === "held" && play.ball.by === f.id)
      f.busyUntil = Math.max(f.busyUntil, f.skid.stand);
    delete f.skid;
  }
  if (play.tick < f.busyUntil && !f.lunge) {
    if (f.vx !== 0 || f.vz !== 0) moveToward(f, null, body, weather?.wetness);
    return stopAtWall(f, park);
  }
  const intent = play.intents[f.id];
  const wants =
    intent?.do === "go" || intent?.do === "dive"
      ? intent.to
      : intent?.do === "cover"
        ? coversAt(play, f, intent.bag as Bag, runners)
        : null;
  const to = giveWay(f, wants, inHisWay(play, f, runners));
  if (!to && f.vx === 0 && f.vz === 0) return;
  // Off the ground, nobody stops or turns.
  if (f.lunge && (f.lunge.kind || intent?.do !== "dive")) drift(f);
  else {
    const by = intent?.do === "go" ? intent.by : undefined;
    moveToward(
      f,
      to,
      body,
      weather?.wetness,
      by === undefined ? undefined : (by - play.tick) / TICKS,
    );
  }
  stopAtWall(f, park);
};

/** Keep the runner on the same base path during a slide. After first touch
 * the lead limb can keep moving straight across the base, never around the
 * corner toward the next one. The existing field clock resolves all ties. */
const skid = (
  play: LivePlay,
  r: RunnerNow,
  slide: NonNullable<RunnerNow["slide"]>,
  physics: BatPhysics,
  clock?: FieldClock,
) => {
  const { bag, way } = slide;
  const step = moveSlide(slide, physics, play.tick);
  r.along = slideAlong(slide);
  r.pace = slide.phase === "enter" ? way * slide.speed : 0;
  if (step.arrival !== undefined) {
    clock?.arrivals.push({
      runner: r,
      bag,
      when: step.arrival,
      returning: way < 0 || slide.retouch !== undefined,
    });
  }
  if (step.lost !== undefined) clock?.unprotected?.set(r, step.lost);
  if (step.finished) {
    delete r.slide;
    delete r.sliding;
  }
};

/** Metres that two runners on the same path stay apart. */
const APART = 1;
/** Somebody who was knocked down slides on over the dirt, never as far as a base. */
const tumble = (r: RunnerNow, ahead?: RunnerNow, behind?: RunnerNow) => {
  // A shove can send him across the path as well as along it. Dirt
  // slows his actual velocity once, in the direction he is sliding.
  const drag = (0.5 * 9.81) / TICKS;
  const side = r.aside;
  if (side && (side.vx || side.vz)) {
    const [ux, uz] = headingOf(r.along, r.pace < 0);
    const speed = hypot(ux * r.pace + side.vx, uz * r.pace + side.vz);
    const keep = speed > drag ? (speed - drag) / speed : 0;
    r.pace *= keep;
    side.vx *= keep;
    side.vz *= keep;
    side.x += side.vx / TICKS;
    side.z += side.vz / TICKS;
  } else {
    const slower = Math.max(0, Math.abs(r.pace) - drag);
    r.pace = r.pace < 0 ? -slower : slower;
  }
  const backTo = (r.mustReturn ? r.from : r.touched) * LEG;
  const least = Math.max(backTo + (r.along > backTo ? 0.02 : 0), behind?.along ?? 0);
  const most = Math.min((r.touched + 1) * LEG - 0.5, ahead?.along ?? Infinity);
  const to = r.along + r.pace / TICKS;
  if (to > least && to < most) r.along = to;
  else r.pace = 0;
};
/** Metres beside his line from which a runner can still go down for a base. */
const OFF_LINE = 0.15;

const moveRunner = (
  play: LivePlay,
  r: RunnerNow,
  ahead: RunnerNow | undefined,
  behind: RunnerNow | undefined,
  facts: PlayFact[],
  hands: Hands,
  dice: Dice,
  physical: boolean,
  clock?: FieldClock,
) => {
  if (play.tick < r.starts) return;
  if (r.down !== undefined) {
    if (play.tick < r.down) return tumble(r, ahead, behind);
    delete r.down;
  }
  if (crossingFirst(r)) {
    r.pace = nextPace(r, 1);
    r.along = Math.min(LEG, r.along + r.pace / TICKS);
    if (r.along === LEG) r.pace = roundBag(r.pace, r.quick);
    return;
  }
  // A saved stride can already be on the lip. Its touch precedes this
  // tick's motion even if the runner stopped exactly at the edge.
  const toFirst = physical && hands.physics && r.from === 0 && r.touched === 0;
  if (toFirst && clock && r.along >= FIRST_TOUCH) {
    r.pace = Math.max(0, r.pace);
    return reachFirst(clock, r, 0, r.along + r.pace / TICKS);
  }
  if (r.slide && hands.physics) return skid(play, r, r.slide, hands.physics, clock);
  // The previous plant may have missed to the side. A second try can
  // be entirely lateral, even with no speed along the path.
  if (clock && hands.physics && isOnBag(r.along)) {
    const here = Math.round(r.along / LEG) as Bag;
    const returning = r.mustReturn && here === r.from;
    if (returning || (!r.mustReturn && here === r.touched + 1 && r.along === here * LEG)) {
      clock.arrivals.push({ runner: r, bag: here, when: 0, returning });
      return;
    }
  }
  // After a catch there is only one way to go.
  const intent = r.mustReturn
    ? "retreat"
    : ((play.intents[r.id] as RunIntent | undefined)?.do ?? "hold");
  // Standing on a bag, there is nothing to slow down from.
  const rests =
    intent !== "advance" &&
    isOnBag(r.along) &&
    !r.mustReturn &&
    r.touched === Math.round(r.along / LEG);
  const way = intent === "advance" ? 1 : intent === "retreat" ? -1 : 0;
  if (rests) r.pace = 0;
  else if (physical) {
    const target = way > 0 ? ((r.touched + 1) as Bag) : r.mustReturn ? r.from : r.touched;
    const gap = Math.abs(target * LEG - r.along);
    // Run through first. A return to first, or a contested later base, can warrant a slide.
    const challenged =
      !r.sliding && target !== 0 && (way < 0 || (way > 0 && target > 1)) && contested(play, target);
    if (r.mustReturn && r.pace > 0) delete r.sliding;
    if (challenged && hands.physics && way && target && gap <= Math.abs(r.pace) * 0.38 + 0.25) {
      const room =
        way > 0
          ? !ahead || ahead.along >= target * LEG + 0.5
          : !behind || behind.along <= target * LEG - 0.5;
      if (room && hypot(r.aside?.x ?? 0, r.aside?.z ?? 0) < OFF_LINE) {
        const defender = play.fielders.find((f) => distance([f.x, f.z], BAG_AT[target]) < 2);
        const slide = beginSlide(
          r,
          target,
          way,
          play.tick,
          play.going === r.id,
          defender && [defender.x, defender.z],
          hands.weather,
          dice,
          hands.runners?.get(r.id) ?? hands.physics.body,
        );
        if (slide) {
          r.slide = slide;
          r.sliding = true;
          return skid(play, r, slide, hands.physics, clock);
        }
      }
    }
    r.pace = runnerPace(r, way, gap, challenged && !hands.physics);
  } else r.pace = nextPace(r, way);
  let to = r.along + r.pace / TICKS;
  if (r.pace > 0) {
    // Nobody may pass the runner in front.
    if (ahead) to = Math.max(r.along, Math.min(to, ahead.along - APART));
    const next = (r.touched + 1) as Bag;
    const contact = toFirst ? FIRST_TOUCH : next * LEG;
    if (to < contact) {
      // Held up behind someone, there is no running start to keep.
      r.pace = Math.min(r.pace, (to - r.along) * TICKS);
      r.along = to;
    }
    // Someone who has to go back can't get anywhere by coming to a stop.
    else if (r.mustReturn) r.pace = 0;
    else if (clock) {
      const when = ((contact - r.along) * TICKS) / r.pace;
      if (toFirst) return reachFirst(clock, r, when, to);
      clock.arrivals.push({ runner: r, bag: next, when, returning: false });
      // Block the following runner while the play at this base is being resolved.
      r.along = contact;
    } else touch(play, r, next, facts);
    return;
  }
  if (r.pace < 0) {
    const bag = r.mustReturn ? r.from : r.touched;
    // Nor may anyone go back to a bag, or past a runner, that is behind them.
    const free = behind ? Math.max(bag * LEG, behind.along + APART) : bag * LEG;
    if (clock && bag && to <= bag * LEG && free === bag * LEG && r.along > free) {
      const when = ((free - r.along) * TICKS) / r.pace;
      clock.arrivals.push({ runner: r, bag, when, returning: true });
      r.along = free;
      return;
    }
    if (to < free) r.pace = 0;
    r.along = Math.min(r.along, Math.max(free, to));
    if (r.along === bag * LEG) {
      r.touched = bag;
      r.mustReturn = false;
      r.pace = 0;
    }
  }
};

const release = (play: LivePlay, path: BallPath) => {
  play.ball = { mode: "loose", path };
};

/** Where a throw is aimed. */
const targetOf = (play: LivePlay, to: ThrowTo): GroundSpot => {
  if (typeof to === "number") {
    // To the chest of whoever covers, who stands beside the base.
    const covers = play.fielders.find((f) => {
      const intent = play.intents[f.id];
      return intent?.do === "cover" && intent.bag === to;
    });
    return covers ? coversAt(play, covers, to, running(play).flatMap(asSeen)) : BAG_AT[to];
  }
  const mate = play.fielders.find((f) => f.id === to);
  // Nobody stands still at once, so the throw leads him.
  return mate ? stopsAt(mate) : HOME;
};

/** GUESS, ticks that a fielder takes at most to get a runner out of the way of his throw. */
const WAITS = 20;
/** Metres a second at which he steps to the side meanwhile. */
const SIDESTEP = 2.5;
/** Metres between the middle of a runner and the ball that a fielder wants. */
const LANE = 0.6;
/** Metres before the target in which a runner who gets there with the ball is nobody's fault. */
const AT_THE_BAG = 2;

/**
 * Which way a fielder steps so that his throw doesn't go into a runner, as he runs now: a metre long,
 * or null when nobody is in the way. A slide is below the ball.
 */
const stepAside = (play: LivePlay, f: FielderNow, at: GroundSpot): GroundSpot | null => {
  const far = distance([f.x, f.z], at);
  const [x, z] = [(at[0] - f.x) / far, (at[1] - f.z) / far];
  for (const r of running(play)) {
    if (r.slide) continue;
    for (let gone = 0; gone < far - AT_THE_BAG; gone += f.arm / TICKS) {
      if (stillProne(r, play.tick + (gone * TICKS) / f.arm)) continue;
      const spot = runnerSpot(r, r.along + (r.pace * gone) / f.arm);
      const [dx, dz] = [spot[0] - f.x - x * gone, spot[1] - f.z - z * gone];
      if (hypot(dx, dz) < LANE) return dx * z - dz * x > 0 ? [-z, x] : [z, -x];
    }
  }
  return null;
};

/** Metres beside the target where whoever waits there still reaches the ball easily. */
const BESIDE = 0.5;

/** Where he throws so that it passes a runner, and which way he has to step if that isn't enough. */
const laneFor = (play: LivePlay, f: FielderNow, at: GroundSpot) => {
  const aside = stepAside(play, f, at);
  if (!aside) return { at, aside };
  const past: GroundSpot = [at[0] + aside[0] * BESIDE, at[1] + aside[1] * BESIDE];
  return { at: past, aside: stepAside(play, f, past) && aside };
};

/** Ticks past its target that a throw is worked out at first. Most of them are in a glove by then. */
const PAST_TARGET = 5;
/** The rest of a throw that got past its target with nobody holding it. */
const followThrow = ({ ball, tick }: LivePlay, hands: Hands) => {
  if (ball.mode === "thrown" && tick > ball.path.startTick + (ball.path.arrives ?? 0) + 1)
    ball.path = wholeThrow(ball.path, hands, TICKS);
};

const throwBall = (
  play: LivePlay,
  f: FielderNow,
  to: ThrowTo,
  hands: Hands,
  dice: Dice,
  facts: PlayFact[],
  physical: boolean,
) => {
  play.throws++;
  play.lastThrow = { by: f.id, tick: play.tick };
  const wild = dice.chance("wild", play.throws, f.spot) < (hands.wild[f.id] ?? 0);
  const side = dice.chance("wildSide", play.throws) < 0.5 ? -1 : 1;
  const target = targetOf(play, to);
  const at = hands.physics?.flyBall ? laneFor(play, f, target).at : target;
  const toBag = typeof to === "number";
  const distanceToTarget = distance([f.x, f.z], at);
  const scale = clamp(distanceToTarget / 30, 0.15, 1.7);
  const fromKnees = kneeThrow(f, play.tick, distanceToTarget);
  const arm = f.arm * (fromKnees ? (supportOf(hands, f)?.kneeRatio ?? KNEE_SPEED) : 1);
  const spread = scale * (0.13 + 3 * (hands.wild[f.id] ?? 0)) * (fromKnees ? 1.3 : 1);
  const aim = (key: string) => spread * clamp(dice.normal(key, play.throws, f.spot), -3, 3);
  const low =
    hands.physics &&
    !wild &&
    distanceToTarget > 12 &&
    dice.chance("inDirt", play.throws, f.spot) < (hands.wild[f.id] ?? 0) * scale;
  const targetHeight = hands.physics
    ? low
      ? -0.25 - 0.7 * dice.chance("hopDepth", play.throws)
      : (toBag ? 1.12 : 1.27) + aim("throwHeight")
    : undefined;
  const offLine = wild ? side * 3.2 : hands.physics ? aim("throwSide") : 0;
  play.ball = {
    mode: "thrown",
    path: thrownPath(
      [f.x, f.z],
      at,
      arm * (1 + clamp(dice.normal("arm", play.throws), -2, 2) * 0.04),
      offLine,
      play.tick,
      {
        weather: hands.weather,
        physics: hands.physics,
        targetHeight,
        // The picture needs all of it, whoever catches it.
        ...(!play.track && { after: PAST_TARGET }),
        ...(fromKnees && { releaseHeight: 0.84 }),
      },
    ),
    to,
    wild,
    ...(to === 2 && { behindSecond: target[1] < BAG_AT[2][1] }),
  };
  f.busyUntil = play.tick + 20;
  facts.push({
    type: "threw",
    by: f.id,
    to,
    tick: play.tick,
    ...(fromKnees && { fromKnees: true as const }),
    ...(physical && play.track ? { path: play.ball.path } : {}),
  });
};

const mistake = (
  play: LivePlay,
  by: PlayerId,
  how: "drop" | "throw",
  inAir: boolean,
  effort: Effort,
  facts: PlayFact[],
) => {
  play.errors.push({ id: by, tick: play.tick, how, inAir, effort });
  play.firstUp ??= by;
  facts.push({ type: "misplayed", by, how, effort, tick: play.tick });
};

/**
 * The bags that a dead ball gives a runner. An infielder's first play counts from the pitch, unless
 * everybody has moved up by then. Any other throw counts from the bag he had as it was let go.
 */
const basesFor = (play: LivePlay, r: RunnerNow): number => {
  const { throws, lastThrow, fielders, outs, reached } = play;
  // A pitch that got away gives one.
  if (!lastThrow) return r.from + (play.start === "contact" ? 2 : 1);
  const thrown = lastThrow.tick;
  // A catch has already taken back the bags of whoever left too soon.
  const had = ({ id, from }: RunnerNow) =>
    Math.max(
      from,
      ...reached.filter((one) => one.id === id && one.tick <= thrown).map(({ bag }) => bag),
    );
  const thrower = fielders.find(({ id }) => id === lastThrow.by);
  const infield = thrower !== undefined && !isOutfield(thrower.spot);
  const firstPlay = throws === 1 && infield && !outs.some(({ tick }) => tick <= thrown);
  const allMovedUp = running(play).every((one) => had(one) > one.from);
  return (firstPlay && !allMovedUp ? r.from : had(r)) + 2;
};

/**
 * The force that a wild throw would have made, and when it was due at the bag. After an out there is
 * none: a wild throw for the second one is no error by itself (rule 9.12).
 */
const forcePassed = (play: LivePlay, { path, to }: { path: BallPath; to: ThrowTo }) => {
  const due = Math.ceil(path.startTick + (path.arrives ?? Infinity));
  if (typeof to !== "number" || due > play.tick || play.outs.length > 0) return;
  // Within one tick nobody can tell who was first, and a tie goes to the runner.
  const beaten = (r: RunnerNow) =>
    !play.reached.some(({ id, bag, tick }) => id === r.id && bag === to && tick <= due);
  // Everybody as he was before anyone moved up: only the force counts.
  const runners = play.runners.map((r) => ({ ...r, touched: r.from }));
  const before = { ...play, runners };
  const isForced = runners.some((r) => forcedTo(before, r) === to && beaten(r));
  return isForced ? { tick: due, forceAt: to } : undefined;
};

/** Nobody could reach the throw. It is an error of whoever threw it. */
const wildThrow = (play: LivePlay, facts: PlayFact[]) => {
  const { ball, handled, errors } = play;
  const thrower = handled[handled.length - 1];
  if (ball.mode !== "thrown" || !ball.wild || !thrower) return;
  mistake(play, thrower, "throw", false, "routine", facts);
  const lost = forcePassed(play, ball);
  if (lost) Object.assign(errors[errors.length - 1]!, { receivedThrow: true, ...lost });
};

/** A throw or a loose ball in a dugout or among the seats ends the play, and the runners move up. */
const deadBall = (play: LivePlay, facts: PlayFact[]) => {
  wildThrow(play, facts);
  play.over = "outOfPlay";
  facts.push({ type: "ballOver", how: "outOfPlay", tick: play.tick });
  // All of it is settled before the first of them moves. Nobody gets as far as the one ahead of him.
  let ahead = 5;
  const awards = running(play)
    .sort((a, b) => b.from - a.from)
    .map((r) => {
      const last = Math.min(4, ahead - 1, basesFor(play, r));
      ahead = last === 4 ? 5 : last;
      return [r, last] as const;
    });
  for (const [r, last] of awards) {
    // Whoever had to go back owes every bag again, home too if he had crossed it.
    if (r.mustReturn) r.touched = r.from;
    r.mustReturn = false;
    while (r.touched < last) touch(play, r, (r.touched + 1) as Bag, facts);
  }
};

/** Once in a row: a pitcher may pick up what came off his own leg. */
const handles = ({ handled }: LivePlay, id: PlayerId) => {
  if (handled[handled.length - 1] !== id) handled.push(id);
};

const gather = (
  hands: Hands,
  play: LivePlay,
  f: FielderNow,
  inAir: boolean,
  dice: Dice,
  facts: PlayFact[],
  touchTick?: number,
  tagged?: readonly PlayerId[],
) => {
  const thrown = play.ball.mode === "thrown";
  const effort = f.skid
    ? "dive"
    : play.ball.mode === "batted"
      ? effortOf(play, f, inAir)
      : (f.lunge?.how ?? "routine");
  if (f.lunge) land(play, f, "held", hands.weather, supportOf(hands, f));
  else if (!thrown && !f.skid) {
    // Chasing a ball down means stopping and turning before a throw.
    const some = 1 + clamp(dice.normal("turn", f.spot), -1.8, 2) * turnSpread(f.spot);
    const settled = inAir && hypot(f.vx, f.vz) < 2;
    f.busyUntil = play.tick + Math.round(turnTime(f.spot, f.ran, settled) * some * TICKS);
  }
  play.ball = { mode: "held", by: f.id, since: play.tick };
  handles(play, f.id);
  play.firstUp ??= f.id;
  facts.push({
    type: "fielded",
    by: f.id,
    inAir,
    effort,
    tick: play.tick,
    ...(f.skid && { skid: f.skid }),
    ...(touchTick !== undefined ? { touchTick } : {}),
  });
  if (!inAir) return;
  caughtFly(play, tagged, hands.physics);
  const batter = play.runners.find((r) => r.from === 0);
  if (batter && batter.done === null)
    putOut(play, { id: batter.id, how: "caught", at: null }, facts);
};

const putOut = (
  play: LivePlay,
  out: Pick<LivePlay["outs"][number], "id" | "how" | "at" | "call">,
  facts: PlayFact[],
) => {
  const runner = play.runners.find((r) => r.id === out.id)!;
  runner.done = "out";
  const made = { ...out, credit: [...play.handled], tick: play.tick };
  play.outs.push(made);
  facts.push({ type: "out", out: made });
  // The fielder who made the out starts the next one.
  play.handled = play.handled.slice(-1);
};

/** Will a fielder who has left the feet have a better chance at the ball a moment from now? */
const getsEasier = (
  play: LivePlay,
  f: FielderNow,
  path: BallPath,
  far: number,
  park?: Ballpark,
  physical = false,
): boolean => {
  if (!f.lunge || play.tick + 1 >= f.lunge.until) return false;
  if (!physical && path.leaves && play.tick + 1 >= path.leaves.tick) return false;
  const now = ballAt(path, play.tick);
  // A diving glove can wait for an approaching ball, but cannot anticipate a
  // bad hop or a carom. Only the historical engine reads the next sample.
  const last = ballAt(path, play.tick - 1);
  if (physical && last.landed !== now.landed) return false;
  const next = physical
    ? {
        x: 2 * now.x - last.x,
        z: 2 * now.z - last.z,
        height: 2 * now.height - last.height,
        landed: now.landed,
      }
    : ballAt(path, play.tick + 1);
  if (physical && !now.landed && next.height <= 0) return false;
  const { reach, top } = lungeReach(f.lunge.how, [f.x, f.z], park);
  if (next.height > top || next.landed !== now.landed) return false;
  const then = distance([f.x + f.vx / TICKS, f.z + f.vz / TICKS], [next.x, next.z]);
  // At full stretch, the glove waits for the ball to come as near as it will; over the fence, as low.
  if (far > REACH.standing.reach) return then < far;
  return top === REACH.fence.top && then < reach && next.height < now.height;
};

type Lunge = "dive" | "leap";
/** Chance that an average fielder doesn't come up with a ball at the end of a dive or a leap. */
const hardness = (
  f: FielderNow,
  how: Lunge,
  far: number,
  height: number,
  inAir: boolean,
  park?: Ballpark,
) => {
  const { standing, dive } = REACH;
  const { top } = lungeReach(how, [f.x, f.z], park);
  if (how === "leap") {
    const up = clamp((height - standing.top) / (top - standing.top), 0, 1);
    // There is time to set the feet at the fence, and none under a line drive.
    return (top === REACH.fence.top ? 0.15 : 0.3) + 0.5 * up;
  }
  const part = clamp((far - standing.reach) / (dive.reach - standing.reach), 0, 1);
  return inAir ? 0.25 + 0.5 * part : 0.3 + 0.45 * part;
};

const callFoul = (play: LivePlay, facts: PlayFact[]) => {
  play.over = "foul";
  facts.push({ type: "ballOver", how: "foul", tick: play.tick });
};

/** Ticks until somebody whose hand a ball has just left can reach for it again. */
const PAST = Math.ceil(TICKS * 0.32);

/** Seconds to see where a ball goes that jumps out, how fast a hand gets there, and how far at most. */
const GRABS = { sees: 0.2, speed: 4, across: 2.2 };

/**
 * A hand that has just lost the ball has to get from there to wherever the ball is now. Beyond the
 * reach of an arm his legs bring him, so the hand itself never has further to go than across.
 */
const grabsAgain = ({ errors }: LivePlay, f: FielderNow, path: BallPath, tick: number): boolean => {
  // The drop is noted at the end of the tick of the touch. The ball is on its own from within that
  // tick, or from when it is out of the leather, and before he can have had it again.
  const drops = errors.some(({ id, how, tick: when }) => {
    const later = path.startTick - when;
    return id === f.id && how === "drop" && later > -1 && later < PAST;
  });
  if (!drops) return true;
  const [from, to] = [ballAt(path, path.startTick), ballAt(path, tick)];
  const away = hypot(hypot(to.x - from.x, to.z - from.z), to.height - from.height);
  const since = (tick - path.startTick) / TICKS - GRABS.sees;
  return Math.min(away, GRABS.across) <= GRABS.speed * Math.max(0, since);
};

/** Tagging up is legal from first touch, even if a different glove completes the catch. */
const retouches = (play: LivePlay, { tagged }: FlyTouch, physics?: BatPhysics) => {
  for (const r of play.runners) {
    if (r.from && !r.done && onRunnerBase(r, r.from, physics) && !tagged.includes(r.id))
      tagged.push(r.id);
  }
};

/** A tip can still be caught. A ball jarred loose on landing is already down. */
const loseCatch = (
  play: LivePlay,
  f: FielderNow,
  inAir: boolean,
  foul: boolean,
  touchTick: number,
  { path: deflection, glove }: Dropped,
  facts: PlayFact[],
  tip?: FlyTouch,
  physics?: BatPhysics,
) => {
  const { tick } = play;
  const by = f.id;
  const effort = f.skid ? "dive" : effortOf(play, f, inAir);
  endLunge(play, f);
  f.busyUntil = f.skid?.stand ?? tick + PAST;
  play.errors.push({ id: by, tick, how: "drop", inAir, effort });
  play.firstUp ??= by;
  facts.push({
    type: "misplayed",
    by,
    how: "drop",
    effort,
    tick,
    touchTick,
    ...(f.skid && { skid: f.skid }),
    ...(play.track && { deflection, ...(glove && { glove }) }),
  });
  if (tip) {
    retouches(play, tip, physics);
    play.ball = { mode: "batted", path: deflection, tip };
    return;
  }
  release(play, deflection);
  if (foul && inAir) callFoul(play, facts);
};

const tipDown = (play: LivePlay, path: BallPath, tip: FlyTouch, facts: PlayFact[]) => {
  release(play, path);
  if (tip.foul) callFoul(play, facts);
};

/** A ball back at the pitcher: his glove has the first chance, and what gets by can strike him. */
const hitBack = (play: LivePlay, { pitcher }: Hands, path: BallPath) => {
  const { tick } = play;
  const by = play.fielders.find(({ spot }) => spot === "P");
  if (!pitcher || !by) return null;
  // A ball that has struck him already goes on past his glove.
  const isPast = !!by.skid || struckHim(path, tick - 1);
  // Somebody who has just missed it gets no second try before he is ready again.
  const part = isPast || tick < by.busyUntil ? null : gloveMeets(path, tick, pitcher, TICKS);
  if (part !== null) return { by, part };
  if (strikesHim(path, tick)) {
    by.busyUntil = Math.max(by.busyUntil, tick + Math.round(SHAKEN * TICKS));
    // Whoever turns it into an out had it from him.
    handles(play, by.id);
  }
  return null;
};

const placesOf = (runners: readonly RunnerNow[]) =>
  new Map(runners.map((r) => [r.id, runnerSpot(r)]));

/**
 * A throw that strikes a runner bounces off him and stays live: he is out only if he gets in its way
 * on purpose, and nobody here does. It is the thrower's error if it cost a force out or somebody gets a base for it.
 */
const strikesRunner = (
  play: LivePlay,
  hands: Hands,
  were: ReadonlyMap<PlayerId, GroundSpot>,
  facts: PlayFact[],
): boolean => {
  const { ball, tick } = play;
  if (ball.mode !== "thrown") return false;
  const runners = running(play);
  const now = placesOf(runners);
  for (const { id, slide, down, pushed } of runners) {
    const [from, to] = [were.get(id), now.get(id)!];
    if (!from) continue;
    const path = offRunner(
      hands.physics,
      ball.path,
      tick,
      { id, from, to, slide, down, pushed },
      hands.weather,
    );
    // Whoever it is for has it by then.
    const blow = path && path.startTick + path.strikes![0]!.tick;
    const caught = ball.path.startTick + (ball.path.arrives ?? tick);
    if (!path || (caught > tick - 1 && blow! >= caught)) continue;
    const by = play.handled[play.handled.length - 1]!;
    const forceAt = forceAhead(play);
    play.errors.push({
      ...{ id: by, tick, how: "throw", inAir: false, effort: "routine", receivedThrow: true },
      ...(forceAt && { forceAt }),
    });
    facts.push({ type: "struck", runner: id, by, tick, ...(play.track && { path }) });
    release(play, path);
    return true;
  }
  return false;
};

const moveBall = (
  play: LivePlay,
  hands: Hands,
  dice: Dice,
  facts: PlayFact[],
  clock: FieldClock | undefined,
  physical: boolean,
) => {
  const { ball, tick } = play;
  if (ball.mode === "held") return;
  // A dive that closed around an airborne ball is still live until landing.
  if (ball.mode === "batted" && ball.path.startTick > 0) {
    const f = play.fielders.find((fielder) => fielder.pocket);
    if (f?.pocket) {
      retouches(play, f.pocket, hands.physics);
      const { touchTick, landing, foul, tagged } = f.pocket;
      if (tick < landing) return;
      const lost = landingDrop(f, ball.path, hands.weather, hands.physics);
      delete f.pocket;
      if (lost) return loseCatch(play, f, true, foul, touchTick, { path: lost }, facts);
      if (clock) clock.possession = 1;
      return gather(hands, play, f, true, dice, facts, touchTick, tagged);
    }
  }
  const at = ballAt(ball.path, tick);
  const { leaves } = ball.path;
  if (leaves && tick >= leaves.tick) {
    if (leaves.how === "outOfPlay") return deadBall(play, facts);
    play.over = leaves.how;
    facts.push({ type: "ballOver", how: leaves.how, tick });
    if (leaves.how === "foul") return;
    for (const r of running(play)) {
      const last = leaves.how === "fence" ? 4 : Math.min(4, r.from + 2);
      while (r.touched < last) touch(play, r, (r.touched + 1) as Bag, facts);
    }
    return;
  }
  const gone = tick - ball.path.startTick;
  const batted = ball.mode === "batted";
  const tip = batted ? ball.tip : undefined;
  // A second glove can reach a ricochet as soon as it leaves the first one, even in the
  // six ticks that protect the original release from instant pickups.
  if (gone < (tip ? 0 : 6)) return;
  if (tip) retouches(play, tip, hands.physics);
  const comebacker = batted && physical && !tip ? hitBack(play, hands, ball.path) : null;
  let near: FielderNow | null = comebacker?.by ?? null;
  let least = near ? 0 : Infinity;
  let glove = 0,
    top = 0;
  // Nobody cuts off a throw on its way to a bag.
  const there =
    ball.mode !== "thrown" ||
    distance([at.x, at.z], targetOf(play, ball.to)) < 4 ||
    gone > (ball.path.arrives ?? ball.path.lands);
  if (there && !near)
    for (const f of play.fielders) {
      const far = distance([f.x, f.z], [at.x, at.z]);
      const limits = f.lunge
        ? lungeReach(f.lunge.how, [f.x, f.z], hands.weather?.park)
        : f.spot === "P" && batted
          ? REACH.pitcher
          : REACH.standing;
      const reach = Math.max(limits.reach, ball.mode === "thrown" ? 1.5 : 0);
      // Under a glove held out flat, or over one held up.
      if (f.skid || tick < f.busyUntil || at.height > limits.top || far >= reach || far >= least)
        continue;
      const margin =
        batted && hands.weather?.sun
          ? gloveMargin(ball.path, tick, f, hands.weather.sun, hands.heights?.[f.id])
          : 0;
      if (far >= reach - margin || at.height > limits.top - margin) continue;
      if (!grabsAgain(play, f, ball.path, tick)) continue;
      if (getsEasier(play, f, ball.path, far, hands.weather?.park, physical)) continue;
      least = far;
      near = f;
      glove = reach - margin;
      top = limits.top - margin;
    }
  if (near) {
    if (clock) {
      clock.possession =
        comebacker?.part ??
        reception(
          ball.path,
          tick,
          near,
          clock.previous.get(near)!,
          glove,
          top,
          ball.mode === "thrown" ? targetOf(play, ball.to) : null,
          !!tip,
        );
    }
    const inAir =
      batted &&
      (!at.landed ||
        (clock !== undefined && gone - 1 + clock.possession < ball.path.lands - 1e-10));
    const touch = clock ? ballAt(ball.path, tick - 1 + clock.possession) : at;
    // Check the fractional reception before ruling a tipped ball down.
    // Its first glove fixed fair/foul even if it has since crossed the line.
    if (tip && !inAir) {
      tipDown(play, ball.path, tip, facts);
      if (!tip.foul) gather(hands, play, near, false, dice, facts);
      return;
    }
    // Once it struck a base or the pitcher it is fair for good, wherever it goes from there.
    const staysFair =
      !!ball.path.strikes?.some((one) => one.tick <= gone && one.kind === "base") ||
      struckHim(ball.path, tick);
    const foulTouch =
      tip?.foul ?? (physical && batted && !staysFair && !isFair([touch.x, touch.z]));
    const effort = effortOf(play, near, inAir);
    const { lunge: leaving } = near;
    const touchTick = clock ? tick - 1 + clock.possession : tick;
    const dive =
      hands.physics && batted && leaving?.kind
        ? diveContact(
            hands.physics,
            near,
            ball.path,
            touchTick,
            least,
            hands.hard[near.id] ?? 1,
            dice,
          )
        : null;
    if (batted && leaving) {
      const missed = dive
        ? dive.kind === "missed"
        : dice.chance("lunge", near.spot, leaving.until) <
          (hands.hard[near.id] ?? 0) *
            hardness(near, leaving.how, least, at.height, inAir, hands.weather?.park);
      if (missed) {
        // No touch. A player committed to a dive still has to land.
        land(play, near, "missed", hands.weather, supportOf(hands, near));
        facts.push({
          type: "missed",
          by: near.id,
          how: leaving.how,
          tick,
          ...(near.skid && { skid: near.skid }),
        });
        if (tip && at.landed) tipDown(play, ball.path, tip, facts);
        return;
      }
    }
    // A miss is no touch. A pickup or bobble before the bag fixes a
    // grounder's status at contact, even if it first bounced fair.
    if (
      foulTouch &&
      !inAir &&
      alongLine(touch.x, touch.z) < LEG &&
      !ball.path.points.some(
        ([t, x, , z]) => t >= ball.path.lands && t <= gone && alongLine(x, z) >= LEG,
      )
    ) {
      return callFoul(play, facts);
    }
    if (dive && dive.kind !== "missed") {
      land(play, near, "held", hands.weather, supportOf(hands, near));
      if (dive.kind === "deflected") {
        const dropped = outOfGlove(touch, dive.way ? touchTick : tick, dive, hands);
        const first = inAir ? (tip ?? { touchTick, foul: foulTouch, tagged: [] }) : undefined;
        return loseCatch(
          play,
          near,
          inAir,
          foulTouch,
          touchTick,
          dropped,
          facts,
          first,
          hands.physics,
        );
      }
      if (!inAir) return gather(hands, play, near, false, dice, facts, touchTick);
      play.ball = {
        mode: "batted",
        path: closingGlove(near, ball.path, tick, touchTick, foulTouch, dive, hands.weather),
      };
      if (tip) near.pocket!.tagged = tip.tagged;
      retouches(play, near.pocket!, hands.physics);
      return;
    }
    if (ball.mode === "thrown" && hands.physics) {
      const result = receiveThrow(
        hands.physics,
        ball.path,
        tick,
        near,
        play.throws,
        hands.drop[near.id] ?? 0,
        dice,
        hands.weather,
      );
      if (result.kind !== "held") {
        // A touch does not put the ball in the hand. Leave it live, without
        // force, tag, relay or fly-out credit, until somebody recovers it.
        const bag = typeof ball.to === "number" ? ball.to : undefined;
        const forced = bag && running(play).find((r) => forcedTo(play, r) === bag);
        const arrival = clock?.arrivals.find((a) => a.runner === forced && a.bag === bag);
        const fraction = clock?.possession ?? 1;
        const previous = clock?.previous.get(near);
        const foot: GroundSpot = previous
          ? [
              previous[0] + (near.x - previous[0]) * fraction,
              previous[1] + (near.z - previous[1]) * fraction,
            ]
          : [near.x, near.z];
        const forceAt =
          bag && forced && (!arrival || arrival.when > fraction) && planted(foot, bag, near)
            ? bag
            : undefined;
        const fault = ball.wild ? play.handled[play.handled.length - 1] : undefined;
        const effort: Effort = near.lunge?.how ?? "routine";
        play.errors.push({
          id: fault ?? near.id,
          tick,
          how: fault ? "throw" : "drop",
          inAir: false,
          effort,
          receivedThrow: true,
          ...(forceAt ? { forceAt } : {}),
        });
        // The play log identifies whose glove the ball passed. The scorer
        // separately attributes a wayward delivery to the thrower.
        facts.push({
          type: "misplayed",
          by: near.id,
          how: "drop",
          effort,
          tick,
          ...(result.kind === "missed"
            ? { untouched: true }
            : play.track
              ? { deflection: result.path, ...(result.glove && { glove: result.glove }) }
              : {}),
        });
        endLunge(play, near);
        near.busyUntil = tick + PAST;
        release(play, result.kind === "missed" ? wholeThrow(ball.path, hands, TICKS) : result.path);
        return;
      }
    }
    // A fly or a line drive has to stay in the leather.
    const inGlove = batted && inAir && hands.physics?.flyInto;
    if (inGlove) {
      const result = receiveFly(
        hands.physics!,
        ball.path,
        touchTick,
        near,
        { running: effort === "running", careless: hands.hard[near.id] ?? 1 },
        dice,
        hands.weather,
      );
      if (result.kind === "deflected") {
        const first = tip ?? { touchTick, foul: foulTouch, tagged: [] };
        return loseCatch(
          play,
          near,
          inAir,
          foulTouch,
          touchTick,
          result,
          facts,
          first,
          hands.physics,
        );
      }
      if (result.kind === "missed") {
        // It flies on past the glove, still to be caught by somebody else.
        play.errors.push({ id: near.id, tick, how: "drop", inAir, effort });
        facts.push({ type: "misplayed", by: near.id, how: "drop", effort, tick, untouched: true });
        endLunge(play, near);
        near.busyUntil = tick + PAST;
        return;
      }
    }
    const slips =
      inAir && effort === "running"
        ? 0.07 * (hands.hard[near.id] ?? 0)
        : (hands.drop[near.id] ?? 0) * (inAir ? 0.25 : 1);
    if (!batted || inGlove || dice.chance("glove", near.spot, play.errors.length) >= slips)
      return gather(
        hands,
        play,
        near,
        inAir,
        dice,
        facts,
        batted && (clock || tip) ? touchTick : undefined,
        tip?.tagged,
      );
    mistake(play, near.id, "drop", inAir, effort, facts);
    endLunge(play, near);
    near.busyUntil = tick + 40;
    const angle = dice.chance("bobble", play.errors.length) * 6.283;
    release(
      play,
      loosePath(
        angle,
        2 + 3 * dice.chance("kick"),
        tick,
        [at.x, at.z],
        hands.weather?.park,
        hands.physics,
      ),
    );
    if (physical ? foulTouch && inAir : play.foul) callFoul(play, facts);
    return;
  }
  if (tip && at.landed) tipDown(play, ball.path, tip, facts);
  if (ball.mode === "thrown" && gone > (ball.path.arrives ?? ball.path.lands) + 5) {
    wildThrow(play, facts);
    release(play, ball.path);
  }
};

/**
 * Moves everything on the field one fiftieth of a second, by what each player is trying to do,
 * and rules on what happened. Returns true when the players should think again at once.
 */
export const tickPlay = (
  play: LivePlay,
  hands: Hands,
  dice: Dice,
  facts: PlayFact[],
  physical = false,
): boolean => {
  const before = facts.length;
  play.tick++;
  followThrow(play, hands);
  const held = play.ball.mode === "held" ? play.ball : null;
  const clock = physical ? fieldClock(play, hands.physics) : undefined;
  const onTheRun = running(play).flatMap(asSeen);
  for (const f of play.fielders) {
    if (clock && (!held || held.by === f.id)) clock.previous.set(f, [f.x, f.z]);
    lunge(play, f, facts, hands);
    if (f.tag && held?.by !== f.id) delete f.tag;
    moveFielder(play, f, onTheRun, hands.weather, supportOf(hands, f));
    if (held?.by !== f.id || play.tick < f.busyUntil) continue;
    const intent = play.intents[f.id];
    if (intent?.do !== "throw") continue;
    if (f.skid && !kneeThrow(f, play.tick, distance([f.x, f.z], targetOf(play, intent.to))))
      continue;
    // No two throws leave the hand after quite the same time.
    const some = clamp(dice.normal("release", f.spot, play.throws), -2, 2);
    // Transfer varies with the play. A rushed exchange cannot compress
    // the entire drive from the planted foot to peak hand speed.
    const body = supportOf(hands, f);
    const windup = body ? (f.skid ? body.kneeWindup : body.windup) : 0;
    // A transfer can overlap a skid, but a drive needs actual support.
    if (play.tick - Math.max(f.busyUntil, f.skid?.knees ?? 0) < windup * TICKS) continue;
    const transfer = Math.max(0, releaseTime(f.spot, play.throws > 0) - windup);
    const wait = (windup + transfer * (1 + some * 0.1)) * TICKS;
    const since = play.tick - held.since - wait;
    if (since < 0) continue;
    const aside =
      hands.physics?.flyBall && since < WAITS && laneFor(play, f, targetOf(play, intent.to)).aside;
    if (aside) {
      if (f.skid) continue;
      f.x += (aside[0] * SIDESTEP) / TICKS;
      f.z += (aside[1] * SIDESTEP) / TICKS;
      continue;
    }
    throwBall(play, f, intent.to, hands, dice, facts, physical);
  }
  const runners = running(play);
  const were = placesOf(runners);
  const crossing = runners.find((r) => crossingFirst(r));
  const startedAt = new Map(runners.map((r) => [r, r.along]));
  const inTheWay = hands.physics?.jostle ? play.fielders.filter((f) => playsBall(play, f)) : [];
  runners.forEach((r, i) => {
    if ((r.down === undefined || r.down <= play.tick) && (r.aside || inTheWay.length))
      sidestep(r, inTheWay);
    moveRunner(play, r, runners[i - 1], runners[i + 1], facts, hands, dice, physical, clock);
  });
  peopleMeet(play, hands, runners, startedAt, were, facts, clock);
  if (clock && hands.physics) checkSteps(clock, hands.physics);
  if (!strikesRunner(play, hands, were, facts)) moveBall(play, hands, dice, facts, clock, physical);
  if (clock) {
    for (const event of contacts(play, clock, hands, dice)) {
      if (outsIn(play) >= 3) break;
      const { runner } = event;
      if (runner.done !== null) continue;
      if (event.call && play.track && !("how" in event)) (play.track.calls ??= []).push(event.call);
      if ("how" in event) {
        // A trailing out may have dissolved this force earlier in the tick.
        const forced = forcedTo(play, runner);
        if (event.how === "force" && forced !== event.at) continue;
        const how = event.how === "tag" && forced ? "force" : event.how;
        runner.along = event.along;
        // Stop a slide where the tag or force beat it. The later touch
        // projected by the runner in this same sample is not a real arrival.
        const afterSlide = runner.slide;
        const beforeSlide =
          clock.slides?.get(runner) ??
          (afterSlide?.start === play.tick
            ? {
                ...afterSlide,
                lateral: lineBeside(afterSlide.bag, afterSlide.way),
                offset: -afterSlide.entry,
              }
            : undefined);
        if (beforeSlide && afterSlide) {
          const end = clock.arrivals.find((a) => a.runner === runner)?.when ?? 1;
          const t = end > 0 ? Math.min(1, event.when / end) : 0;
          const lost = clock.unprotected?.get(runner);
          const base =
            t === 1 || (lost !== undefined && event.when >= lost) ? afterSlide : beforeSlide;
          runner.slide = {
            ...base,
            offset: beforeSlide.offset + t * (afterSlide.offset - beforeSlide.offset),
            lateral: beforeSlide.lateral + t * (afterSlide.lateral - beforeSlide.lateral),
          };
        }
        if (event.call && play.track) (play.track.calls ??= []).push(event.call);
        putOut(
          play,
          { id: runner.id, how, at: event.at, ...(event.call && { call: event.call }) },
          facts,
        );
      } else if (event.returning) {
        runner.touched = event.bag;
        runner.mustReturn = false;
        runner.pace = 0;
        delete runner.sliding;
      } else if (!runner.mustReturn) touch(play, runner, event.bag, facts, event.when);
    }
  } else if (play.ball.mode === "held") {
    const { by, since } = play.ball;
    const holder = play.fielders.find((f) => f.id === by)!;
    for (;;) {
      const [out] = outsIn(play) < 3 ? outsNow(play, holder, since, physical) : [];
      if (!out) break;
      putOut(play, out, facts);
    }
  }
  const settled =
    play.ball.mode === "held" &&
    running(play).every(
      (r) =>
        r.touched !== 0 &&
        isOnBag(r.along) &&
        onRunnerBase(r, r.touched, hands.physics) &&
        !r.slide &&
        !r.mustReturn &&
        !forcedTo(play, r) &&
        play.intents[r.id]?.do !== "advance",
    );
  play.quiet = settled ? play.quiet + 1 : 0;
  return facts.length > before || crossing?.along === LEG;
};

/** Whoever is still in the air when a play ends came up empty too. */
export const endPlay = (play: LivePlay, facts: PlayFact[]): void => {
  for (const f of play.fielders)
    if (f.lunge) facts.push({ type: "missed", by: f.id, how: f.lunge.how, tick: play.tick });
};

/** A runner can stop on a bag before the outfielder finishes turning. Let that first
 * throw leave normally, without asking for another one after a relay or a recovery. */
const sendingItIn = (play: LivePlay): boolean => {
  const { ball, fielders, intents } = play;
  if (ball.mode !== "held" || play.throws || play.start !== "contact") return false;
  const intent = intents[ball.by];
  if (intent?.do !== "throw" || !play.runners.some((r) => r.done === null)) return false;
  const holder = fielders.find((f) => f.id === ball.by);
  if (!holder || !isOutfield(holder.spot)) return false;
  return fielders.some((f) => {
    if (isOutfield(f.spot)) return false;
    if (typeof intent.to === "string") return f.id === intent.to;
    const covering = intents[f.id];
    return covering?.do === "cover" && covering.bag === intent.to;
  });
};

/** True once nothing more can happen. A play that ran far too long sends runners to their bags. */
export const isPlayOver = (play: LivePlay, facts: PlayFact[]): boolean => {
  if (play.over || outsIn(play) >= 3 || (play.quiet >= 10 && !sendingItIn(play))) return true;
  if (play.tick < LONGEST) return false;
  // From the back, so that everyone gets a bag of their own.
  let last = 0;
  for (const r of running(play).reverse()) {
    if (r.mustReturn) r.touched = r.from;
    r.mustReturn = false;
    while (r.touched <= last) touch(play, r, (r.touched + 1) as Bag, facts);
    r.along = r.touched * LEG;
    r.pace = 0;
    last = r.touched;
  }
  facts.push({ type: "stopped", tick: play.tick });
  return true;
};
