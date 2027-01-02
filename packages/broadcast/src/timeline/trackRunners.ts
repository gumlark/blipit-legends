import type { SlideTrack, Track } from "@blipit/engine";
import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { BAG_HALF, bagInset, distance, FIRST } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { smooth } from "@blipit/scene3d/motion/vec";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { RecordedStep, RunnerMove } from "@feat/gameplay/context/playEvents";

import {
  backToBag,
  besideBag,
  bluff,
  type Finish,
  headIn,
  naturalArrival,
  runBases,
  SCORED,
  settleOnBag,
  turnFor,
} from "./baserunning";
import { callAtBag } from "./calls";
import type { Bag } from "./fielding";
import { bagSpot } from "./fielding";
import { follow, spotOn, type Stop, wayOf } from "./followTrack";
import type { LiveBall } from "./inPlay";
import {
  bagOf,
  CLOSE,
  dropBat,
  leaveBox,
  MOVES_IN,
  OUT_OF_BOX,
  PAST_PLATE,
  roleOf,
  slideFor,
  winningRun,
} from "./inPlay";
import { meetRunners } from "./meetRunner";
import { TICKS } from "./recordedBall";
import { slideStops } from "./slideStops";

/** A ball that got to a bag, in somebody's glove. */
export interface BallAtBag {
  bag: Bag;
  t: number;
}

export interface OutOnBases {
  id: string;
  t: number;
  how: "force" | "tag" | "doubledOff";
  /** Null for a tag, wherever it was. */
  bag: Bag | null;
}

interface Bases {
  play: { track: Track; steps: RecordedStep[] };
  caughtAt: number | null;
  byInfield: boolean;
  atBags: BallAtBag[];
  outs: OutOnBases[];
  /** Before this nobody leaves, not even a runner who goes with the pitch. */
  earliest: number;
}

/** Metres a second and seconds: what the fastest runner needs for a stretch. */
const FASTEST = 8.6;
const GETS_GOING = 0.35;
/** Metres a second over the last strides to a bag. */
const LAST_STRIDES = 7.6;
/** How far the ball of the foot lands ahead of the hips in the recorded run, in metres. */
const RUN_STRIKE = 0.35;
/** Metres short of a bag from which a tagged runner is already on the way down. */
const SLIDES_FROM = 4;
/** Metres off the bag, lead included, from which a runner who stays went on a trip of their own. */
const WANDERS = 9;
/** Metres from where they were as the ball was hit that still count as waiting there. */
const WAITS = 2.5;
/** Metres from the plate from which a runner goes on past it when the half ends, beside the catcher. */
const NEARS_PLATE = 6;
const PULLS_UP_AT: GroundPoint = [-1.7, 1.5];
/** Seconds longer than flat out that somebody needs who pulls up on a bag. */
const SLOWS_DOWN = 0.8;
const LEG = 27.43;

interface Trip {
  move: RunnerMove;
  way: Stop[];
  /** When they touched each bag, in order. */
  touched: { bag: Bag; t: number }[];
  out: OutOnBases | undefined;
}

/** On a throw past first the batter can take second standing. The curved path
 * plans the strike by distance. If it lands just late, carry the same stride
 * through first at the recorded instant without changing departure or braking. */
const roundFirst = (track: ActorTrack, start: number, touch: number, second: number) => {
  // Leave the segment spanning the miss alone. The ball must get away first.
  const from = track.path.find((key) => key.t >= start)?.t ?? touch;
  if (touch - from < 0.95 || second - touch < 2.6) return;
  // Sampling caches the travel and gait by track identity. Keep those caches
  // off the draft, which still has the rest of the play to come.
  const before = { ...track };
  const onFirst = (t: number) => {
    const { root, scale, pose } = sampleActor(before, t);
    const joints = jointsOf(pose);
    const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
    return (["l", "r"] as const).some((side) => {
      const [x, y, z] = toWorld(root, scale, solePoint(feet, side));
      const offset = Math.abs(x - FIRST[0] - bagInset(1)) + Math.abs(z - FIRST[1]);
      // The banked stride compresses the raised sole by up to 3 mm.
      return offset < BAG_HALF * Math.SQRT2 && y <= 0.064 && y >= 0.061;
    });
  };
  let low = 0;
  let high = 2 / TICKS;
  if (onFirst(touch) || !onFirst(touch + high)) return;
  for (let i = 0; i < 10; i++) {
    const mid = (low + high) / 2;
    if (onFirst(touch + mid)) high = mid;
    else low = mid;
  }
  // Translate the keys around the plant together. Ease the small difference
  // over the approach and exit, leaving the path and the foot speed intact.
  for (const key of track.path) {
    const approach = smooth((key.t - from) / (touch - 0.3 - from));
    const exit = smooth((touch + 1.6 - key.t) / 1.3);
    key.t -= high * approach * exit;
  }
};

/** Metres along the bases that these moves cover, at least. */
const metresTo = (from: Bag | "batter", to: Bag): number =>
  (from === "batter" ? to + 1 : to - from) * LEG - (from === "batter" ? 0 : 4);

/** Everybody on the bases runs when and where the engine says. Returns when that is settled. */
export const runAsRecorded = (
  live: LiveBall,
  { play, caughtAt, byInfield, atBags, outs, earliest }: Bases,
): { settledAt: number; wonAt: number | null } => {
  const { draft, event, contactAt } = live;
  const { battingTeam: team } = event;
  const clock = (tick: number): number => contactAt + tick / TICKS;
  let settledAt = contactAt;

  /** The ball that made it close for a runner who got to a bag at `t`. */
  const contestAt = (bag: Bag, t: number): number | undefined =>
    atBags
      .map((ball) => ball.bag === bag && ball.t)
      .find((ballT): ballT is number => ballT !== false && ballT > t - 2 && ballT < t + CLOSE);

  const trips = event.moves.map((move): Trip => {
    const id = move.playerId ?? "";
    const touched = play.steps.flatMap((step) =>
      step.type === "touched" && step.runner === id
        ? [{ bag: (step.bag - 1) as Bag, t: clock(step.tick) }]
        : [],
    );
    const way = wayOf(play.track, id, contactAt);
    return { move, way, touched, out: outs.find((one) => one.id === id) };
  });

  /** From here on a dead ball gives the bags. Nobody has got there yet, they walk or trot over. */
  const dead = play.steps.find((step) => step.type === "ballOver" && step.how === "outOfPlay");
  const given = (t: number) => dead !== undefined && "tick" in dead && t >= clock(dead.tick);

  /** When someone sets off for good: at once, or from the bag after a catch. */
  const startOf = ({ move, way }: Trip, { to, arrive }: { to: Bag; arrive: number }): number => {
    if (move.from === "batter") return leaveBox(live);
    const base = bagSpot(move.from);
    if (caughtAt !== null) {
      const left = way.findLast(
        ({ at, t }) => t >= caughtAt - 0.1 && t < arrive && distance(at, base) < 0.7,
      );
      if (left) {
        const actor = draft.get(roleOf(move));
        const spot = besideBag(move.from);
        const t0 = contactAt + 0.3;
        if (left.t > t0 + 1)
          actor.go({ t0, t1: Math.min(t0 + 1.5, left.t), via: [spot], yaw: actor.where(0).yaw });
        return left.t;
      }
    }
    // Whoever went with the pitch is well on the way as the ball is hit.
    const needed = metresTo(move.from, to) / FASTEST + GETS_GOING;
    // Some wait to see whether it is caught.
    const waits =
      way.findLast(({ at, t }) => t < arrive && distance(at, way[0].at) < WAITS)?.t ?? 0;
    return Math.max(earliest, Math.min(Math.max(contactAt + 0.22, waits - 0.3), arrive - needed));
  };

  /** When a fielder first has the ball at a bag that somebody gets to at `t`, or already did. */
  const ballBy = (bag: Bag, t: number): number | undefined =>
    atBags.filter((ball) => ball.bag === bag && ball.t > t - 2).sort((a, b) => a.t - b.t)[0]?.t;

  const measured = (move: RunnerMove, bag: Bag) =>
    play.track.slides?.find((s) => s.runner === move.playerId && s.bag === bag + 1 && s.way === 1);

  type Goal = { to: Bag; arrive: number; finish: Finish; turnLimit?: number };
  type Restart = { from: Bag; start: number };

  /** Run one stretch, starting from the lead or from a bag already secured. */
  const runLeg = (
    trip: Trip,
    { to, arrive, finish: wanted, turnLimit }: Goal,
    restart?: Restart,
  ): { at: number; finish: Finish; ballAt?: number } => {
    const from = restart?.from ?? trip.move.from;
    const slide = measured(trip.move, to);
    let start = restart?.start ?? startOf(trip, { to, arrive });
    let measuredStart = start;
    // A runner racing home can cross standing up. Use the same recorded
    // first step as on a direct slide so the lead does not compress the sprint.
    if (
      !restart &&
      (slide || to === 3 || to === 1) &&
      from !== "batter" &&
      to === from + 1 &&
      caughtAt === null &&
      trip.way.length
    ) {
      const bag = bagSpot(to);
      const lead = distance(trip.way[0].at, bag);
      const first = trip.way.findIndex(({ at }) => distance(at, bag) < lead - 0.05);
      if (first > 0) measuredStart = Math.max(earliest, Math.min(start, trip.way[first - 1].t));
      if (slide || to === 3) start = measuredStart;
    }
    // Out of the box a hitter is a few strides up the line already, and running.
    const possible =
      from === "batter"
        ? start + (distance(draft.get("batter").where(start).at, bagSpot(0)) + to * LEG) / FASTEST
        : start + metresTo(from, to) / FASTEST + GETS_GOING;
    const tick = slide?.contact ?? slide?.points.at(-1)?.[0];
    // A recorded footfall is authoritative. The sprint estimate is for a
    // missing touch, not a lower bound that can move it behind the throw.
    const through =
      from === "batter" &&
      wanted === "through" &&
      arrive > start &&
      trip.move.to === 0 &&
      trip.touched.some((touch) => touch.bag === 0);
    const there = tick !== undefined ? clock(tick) : through ? arrive : Math.max(arrive, possible);
    const ballAt = ballBy(to, there);
    const stops = wanted === "round" && turnFor({ arrive: there, ballAt, turnLimit }) === 0;
    // Nobody pulls up on a bag with the ball right behind them. Otherwise they slow down into it.
    const hurried = stops && ballAt !== undefined && ballAt - there < CLOSE;
    const finish: Finish = slide ? "slide" : hurried ? (to === 0 ? "through" : "slide") : wanted;
    const at = !slide && stops && !hurried ? Math.max(there, possible + SLOWS_DOWN) : there;
    // The route ends at the outside corner. The shoe lands nearer home,
    // before the hips cross that corner. Lead into the plant over the full run.
    let crossing = at;
    if (through && !slide) {
      const batter = draft.get("batter");
      const metres = distance(batter.where(start).at, bagSpot(0));
      const speed = Math.max(OUT_OF_BOX, metres / (at - start));
      crossing += (BAG_HALF + RUN_STRIKE * batter.scale) / speed;
    }
    // After an overthrow the runner may wait at second until the miss.
    // Keep that start and the original settlement clock. Only the last step
    // and the approach to it belong on the recorded touch.
    const afterOverthrow =
      from === 1 &&
      to === 2 &&
      !slide &&
      caughtAt === null &&
      arrive >= possible &&
      play.steps.some(
        (step) => step.type === "misplayed" && step.how === "throw" && clock(step.tick) <= start,
      );
    const plant =
      stops &&
      finish === "round" &&
      (to === 1 || afterOverthrow || !!restart) &&
      trip.move.to === to &&
      arrive > start &&
      !given(arrive) &&
      trip.touched.some((touch) => touch.bag === to && touch.t === arrive);
    if (plant) start = measuredStart;
    runBases(draft, roleOf(trip.move), {
      ...{ from, to, start, finish, arrive: crossing, ballAt, turnLimit },
      slide: slideFor(live, trip.move, to),
      recordedSlide: slide && { track: slide, zero: contactAt },
      // Keep the settlement and score cues. The shoe gets there before the hips stop.
      standingPlant: plant ? arrive : undefined,
      speed: from === "batter" ? OUT_OF_BOX : undefined,
    });
    if (plant && from === "batter" && to === 1) {
      const first = trip.touched.find((touch) => touch.bag === 0);
      const miss = play.steps.find((s) => s.type === "misplayed" && s.how === "throw");
      if (first && miss?.type === "misplayed") {
        const pass = play.steps.findLast((s) => s.type === "threw" && s.tick < miss.tick);
        if (pass?.type === "threw" && pass.to === 1 && pass.by === miss.by)
          roundFirst(draft.get("batter").track, Math.max(start, clock(miss.tick)), first.t, arrive);
      }
    }
    return { at, finish, ballAt };
  };

  // A throw can hit a hitter who has stopped at first, even if he takes
  // second after it gets away. A single run to his final bag puts both
  // him and the deflection several metres away at the moment of impact.
  const hitOnFirst = (
    { move, way, touched }: Trip,
    to: Bag,
    arrive: number,
    finish: Finish,
    turnLimit?: number,
  ) => {
    if (move.from !== "batter" || to > 1 || !way.length) return;
    const blow = play.steps.find((s) => s.type === "struck" && s.runner === move.playerId);
    if (blow?.type !== "struck" || !blow.path) return;
    const impact = blow.path.strikes?.find((s) => s.kind === "runner" && s.id === move.playerId);
    if (!impact) return;
    const t = clock(blow.path.startTick + impact.tick);
    const first = touched.find((s) => s.bag === 0 && s.t < t);
    if (
      !first ||
      distance(spotOn(way, t), FIRST) > BAG_HALF ||
      distance(spotOn(way, t - 0.05), FIRST) > BAG_HALF
    )
      return;
    const runner = draft.get("batter");
    const start = leaveBox(live);
    if (first.t <= start || measured(move, 0) || (to === 1 && arrive <= t)) return;
    runner.go({ t0: start, t1: first.t, from: OUT_OF_BOX, via: [FIRST] });
    // He might have rounded first and come back before the ball got there.
    follow(runner, way, {
      from: first.t,
      until: t,
      spot: FIRST,
      pace: FASTEST,
      brakeAtTurns: true,
    });
    if (to === 0) return { at: first.t, finish: "stop" as const, ballAt: undefined };
    const goes =
      way.findLast((p) => p.t >= t && p.t < arrive && distance(p.at, FIRST) < 0.05)?.t ?? t;
    const ballAt = ballBy(to, arrive);
    const slide = measured(move, to);
    if (slide) finish = "slide";
    runBases(draft, "batter", {
      from: 0,
      to,
      start: goes,
      arrive,
      finish,
      turnLimit,
      ballAt,
      slide: slideFor(live, move, to),
      recordedSlide: slide && { track: slide, zero: contactAt },
    });
    return { at: arrive, finish, ballAt };
  };

  // A runner scrambling back after a catch already ran part of the next leg.
  // Follow that path to the turn and use the measured limb on the return.
  const retreat = (
    { move, way }: Trip,
    track = play.track.slides?.findLast((s) => s.runner === move.playerId && s.way === -1),
    restart?: Restart,
  ) => {
    const tick = track?.contact ?? track?.points.at(-1)?.[0];
    if (!track || tick === undefined) return;
    const role = roleOf(move);
    const bag = (track.bag - 1) as Bag;
    const arrive = clock(tick);
    // Split the path where the runner actually reversed. Following the whole
    // route as one run puts a hairpin at full speed and a stop mid-return.
    const base = bagSpot(bag);
    const from = restart?.start ?? contactAt + 0.2;
    const turn = way.findLast(
      ({ at, t }, i) =>
        i > 0 &&
        i + 1 < way.length &&
        t >= from &&
        t < clock(track.start) &&
        distance(at, base) >= distance(way[i - 1].at, base) &&
        distance(at, base) > distance(way[i + 1].at, base),
    );
    const start = Math.min(turn?.t ?? clock(track.start), arrive - 0.95);
    if (restart && start > from && way.length) {
      // A runner who left a secured bag is already on this path. Replaying
      // the original lead would wipe out the first slide and its touch.
      follow(draft.get(role), way, {
        from,
        until: start,
        pace: FASTEST,
        spot: turn?.at,
        brakeAtTurns: true,
      });
    } else if (!restart && start > from && way.length) {
      const runner = draft.get(role);
      const lead = runner.where(contactAt).at;
      const initial = way[0].at;
      // The staged lead may be shorter than the simulated one. Blend it
      // into the first few metres instead of doubling back to pick it up.
      const blend = distance(lead, initial) + 1;
      // On a caught fly the runner can be far off the base at contact,
      // return to tag up, then break again. Scale the first excursion to
      // the staged lead. Measuring from the initial position on both legs
      // would take the runner toward the base twice on the way back.
      const off = distance(initial, base);
      const retag =
        move.from === bag && caughtAt !== null && off > distance(lead, base)
          ? way.find(({ t, at }) => t < start && distance(at, base) < 0.05)
          : undefined;
      let weight = 1;
      const route = way.map(({ t, at }): Stop => {
        weight = retag
          ? t < retag.t
            ? distance(at, base) / off
            : 0
          : Math.min(weight, Math.max(0, 1 - distance(at, initial) / blend));
        return {
          t,
          at: [at[0] + (lead[0] - initial[0]) * weight, at[1] + (lead[1] - initial[1]) * weight],
        };
      });
      follow(runner, route, {
        from,
        until: start,
        pace: FASTEST,
        spot: turn?.at,
        brakeAtTurns: true,
      });
    }
    runBases(draft, role, {
      from: bag,
      to: bag,
      start,
      arrive,
      finish: "slide",
      recordedSlide: { track, zero: contactAt },
    });
    // The recorded route includes leaving the box. Schedule the release
    // after fitting the slide so the bat change cannot move the original path.
    if (!restart && move.from === "batter") {
      const hitter = draft.get("batter").track;
      const slide = hitter.segments.findLast((s) => s.motion === "slide_head");
      if (track.kind === "head" && slide) slide.keepReturnArm = true;
      dropBat(live);
    }
    return track.retouch === undefined ? arrive : clock(track.retouch);
  };

  /** An overthrow can send the same runner on after a slide. Keep their
   * original role and leave the final call and settlement to the last leg. */
  const run = (trip: Trip, goal: Goal, returning?: SlideTrack) => {
    let restart: Restart | undefined;
    const leg = (next: Goal) => {
      if (!restart && trip.move.to !== "out") {
        const hit = hitOnFirst(trip, next.to, next.arrive, next.finish, next.turnLimit);
        if (hit) return hit;
      }
      return runLeg(trip, next, restart);
    };
    const stops = slideStops(
      play.track.slides,
      trip.move.playerId,
      goal.to,
      trip.way,
      contactAt,
      returning,
    );
    for (const { slide, bag, arrive, leave } of stops) {
      if (slide.way === -1) retreat(trip, slide, restart);
      else leg({ to: bag, arrive, finish: "slide" });
      restart = { from: bag, start: leave };
    }
    if (returning) {
      const at = retreat(trip, returning, restart) ?? goal.arrive;
      return { at, finish: "slide" as const, ballAt: undefined };
    }
    return leg(goal);
  };

  const lastOut = Math.max(...outs.map(({ t }) => t));
  const retire = (trip: Trip, out: OutOnBases): void => {
    const { move, way, touched } = trip;
    const role = roleOf(move);
    const here = spotOn(way, out.t);
    const reached = touched.at(-1)?.bag ?? move.from;
    const ahead = (reached === "batter" ? 0 : Math.min(3, reached + 1)) as Bag;
    const back = out.how === "doubledOff";
    // A tag counts for the bag it was nearest to, which can be the one they came from.
    const behind = (reached === "batter" ? 3 : reached) as Bag;
    const near = distance(here, bagSpot(behind)) < distance(here, bagSpot(ahead)) ? behind : ahead;
    const last = play.track.slides?.findLast((s) => s.runner === move.playerId);
    const bag = last ? ((last.bag - 1) as Bag) : (out.bag ?? near);
    const left = distance(here, bagSpot(bag));
    const more = out.t < lastOut || relayToFirst !== undefined;
    let there = out.t;
    if (last?.way === -1) {
      there = run(trip, { to: bag, arrive: out.t, finish: "slide" }, last).at;
    } else if (!last && (back || (out.how === "tag" && (left > SLIDES_FROM || bag !== ahead)))) {
      // Caught between two bags, or on the way back to one.
      const start = move.from === "batter" ? leaveBox(live) : contactAt + 0.22;
      follow(draft.get(role), way, { from: start, until: out.t + 0.3, pace: FASTEST });
    } else {
      const beaten = Math.max(
        out.t + (out.how === "tag" ? 0.12 : 0.22),
        out.t + left / LAST_STRIDES,
      );
      there = run(trip, { to: bag, arrive: beaten, finish: bag === 0 ? "through" : "slide" }).at;
    }
    const close = !more && there - out.t < CLOSE;
    const t = close ? Math.max(there + 0.25, out.t + 0.75) : out.t + (more ? 0.5 : 0.75);
    callAtBag(draft, bag, { t, call: "out", from: contactAt + MOVES_IN, beaten: there, more });
    settledAt = Math.max(settledAt, t);
    headIn(draft, role, { t: there + 2, team });
  };

  /** The hitter whose fly is caught: as far as they got by then, and in. */
  const caught = ({ move, way, touched }: Trip): void => {
    const role = roleOf(move);
    const batter = draft.get(role);
    const at = caughtAt ?? contactAt + 1;
    const first = touched[0];
    let goes: number;
    if (first && first.t < at) {
      const start = leaveBox(live);
      const speed = OUT_OF_BOX;
      const arrive = first.t;
      runBases(draft, role, { from: "batter", to: 0, start, arrive, finish: "round", speed });
      goes = Math.max(at + 0.6, arrive + 1.4);
    } else {
      const start = leaveBox(live);
      goes = Math.max(at + 0.6, start + 0.7);
      const origin = batter.where(start).at;
      const spot = spotOn(way, at);
      // On a lineout the recorded stop can be behind the last stride of
      // the bat drop. Brake straight ahead before turning for the dugout.
      const firstBase = bagSpot(0);
      const far = distance(origin, firstBase);
      const gone = far - distance(spot, firstBase);
      const k = Math.min(Math.max(gone, OUT_OF_BOX * 0.35), (goes - start) * 5) / far;
      const via: GroundPoint[] = [
        [origin[0] + (firstBase[0] - origin[0]) * k, origin[1] + (firstBase[1] - origin[1]) * k],
      ];
      batter.go({ t0: start, t1: goes, from: OUT_OF_BOX, via });
    }
    const { score } = event.after;
    const lost = event.endsGame && score[team] < score[1 - team];
    if (lost && live.pacing !== "fast")
      goes = batter.play("dejected", goes, "stand", { longest: 2.6 });
    headIn(draft, role, { t: goes, team });
  };

  /** The half was over before they got anywhere, though the event has them on the next bag. */
  const cutShort = ({ move, touched }: Trip): boolean =>
    event.endsHalf && outs.length > 0 && move.from === "batter" && touched.length === 0;

  const moving = trips
    .filter((trip) => trip.move.to !== "out" && trip.move.to !== trip.move.from && !cutShort(trip))
    .map((trip) => {
      const bag = bagOf(trip.move.to);
      // On a catch, what counts is where they got to after it.
      const touch = trip.touched.find(
        (one) => one.bag === bag && (caughtAt === null || one.t > caughtAt - 0.1),
      );
      const force =
        trip.move.from === "batter" && bag === 0 && touch
          ? play.track.calls?.find(
              (call) =>
                call.runner === trip.move.playerId && call.bag === 1 && call.kind === "force",
            )
          : undefined;
      const touchTick = measured(trip.move, bag)?.contact ?? force?.arrivalTick;
      const arrive =
        touchTick !== undefined
          ? clock(touchTick)
          : (touch?.t ?? naturalArrival(trip.move.from, bag, contactAt));
      return { ...trip, bag, arrive, contested: contestAt(bag, arrive) };
    });
  const won = winningRun(event, moving);
  let wonAt: number | null = null;
  if (won) draft.wonBy = roleOf(won.move);
  const called = moving
    .filter((s) => s.contested !== undefined || (s.bag === 0 && byInfield && caughtAt === null))
    .sort((a, b) => a.arrive - b.arrive);
  // One picture for one call: the one with the ball nearest to it.
  // On a broken double play keep the earlier out silent and follow
  // the relay to first, where the final close decision happens.
  const relayToFirst =
    !event.endsHalf && outs.some((out) => out.t === lastOut && out.bag === 1 && out.how === "force")
      ? called.find(
          ({ move, bag, contested, arrive }) =>
            move.from === "batter" &&
            bag === 0 &&
            contested !== undefined &&
            contested >= arrive &&
            arrive > lastOut &&
            play.steps.some(
              (step) =>
                step.type === "threw" &&
                step.to === 1 &&
                clock(step.tick) > lastOut &&
                clock(step.tick) < contested,
            ),
        )
      : undefined;
  const decisive = outs.length
    ? relayToFirst
    : (called.findLast((s) => s.contested) ?? called.at(-1));

  for (const trip of trips) {
    const { move, out, way } = trip;
    if (move.to === "out") {
      if (out) retire(trip, out);
      else caught(trip);
    } else if (cutShort(trip)) {
      follow(draft.get("batter"), way, { from: leaveBox(live), pace: FASTEST });
    } else if (move.to === move.from) {
      const role = roleOf(move);
      const base = bagSpot(move.from as Bag);
      const roams = Math.max(...way.map(({ at }) => distance(at, base)), 0) > WANDERS;
      const returned = retreat(trip);
      if (returned !== undefined) {
        settledAt = Math.max(settledAt, returned + 0.15);
        if (!event.endsHalf && !event.endsGame)
          settleOnBag(draft, role, move.from as Bag, returned + 2.2);
      } else if (!roams) bluff(draft, role, { base: move.from as Bag, t: contactAt });
      else {
        // Once the half or the game is over nobody goes back.
        const isOver = event.endsHalf || event.endsGame;
        const atPlate = isOver && distance(way.at(-1)!.at, bagSpot(3)) < NEARS_PLATE;
        const spot = atPlate ? PULLS_UP_AT : undefined;
        follow(draft.get(role), way, { from: contactAt + 0.2, pace: FASTEST, spot });
        if (!isOver)
          settleOnBag(draft, role, move.from as Bag, Math.max(way.at(-1)!.t, contactAt + 2));
      }
    }
  }
  for (const trip of moving) {
    const { bag, contested, move } = trip;
    const role = roleOf(move);
    const close = contested !== undefined;
    // A throw to a cutoff is not evidence of an attempt to take the next bag.
    // Bound any turn by what the runner actually did after touching this one.
    const turnLimit =
      bag !== 3 && !close
        ? trip.way.reduce((far, { at, t }) => {
            const next = bagSpot((bag + 1) as Bag);
            const ahead = distance(bagSpot(bag), next) - distance(at, next);
            return t > trip.arrive ? Math.max(far, ahead) : far;
          }, 0)
        : undefined;
    // First is the only bag the batter can run straight through safely. A
    // cosmetic turn towards second would show a tag opportunity that never existed.
    const wanted: Finish =
      bag === 0
        ? byInfield || close || !turnFor({ arrive: trip.arrive, turnLimit })
          ? "through"
          : "round"
        : close
          ? "slide"
          : bag === 3
            ? "score"
            : "round";
    const {
      at: arrive,
      finish,
      ballAt,
    } = run(trip, { to: bag, arrive: trip.arrive, finish: wanted, turnLimit });
    // Even without a close throw, the result waits for an overslide to resolve.
    const retouch = measured(move, bag)?.retouch;
    const secured = retouch === undefined ? arrive : clock(retouch);
    if (trip.move === won?.move) wonAt = secured;
    if (called.some((one) => one.move === move)) {
      const t = Math.max(arrive + 0.5, close ? contested + 0.5 : 0, secured + 0.35);
      const more = decisive?.move !== move;
      callAtBag(draft, bag, { t, call: "safe", from: contactAt + MOVES_IN, beaten: arrive, more });
      settledAt = Math.max(settledAt, t);
    }
    settledAt = Math.max(settledAt, secured + 0.15);
    if (bag !== 3) {
      if (finish !== "stop") backToBag(draft, role, { to: bag, arrive, finish, ballAt, turnLimit });
    } else if (!draft.wonBy)
      headIn(draft, role, {
        ...{ t: arrive + (close ? 1.85 : SCORED), team, jog: true },
        by: close && team === 1 ? PAST_PLATE : undefined,
      });
  }
  meetRunners(live, play);
  return { settledAt, wonAt };
};
