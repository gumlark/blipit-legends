import { batterBrain, holdsUp, pitcherBrain } from "../brains";
import type {
  Call,
  CalledPitch,
  CheckedSwing,
  Game,
  Launch,
  Phase,
  PitchFlight,
  PitchPlan,
  PlayerId,
  Ruling,
  Setup,
  SwingAnswer,
} from "../contract";
import { keep } from "../math";
import { arsenalOf, batSide, kindsOf, pitcherShape, playerOf } from "../people";
import {
  type BatPhysics,
  battedPath,
  blockPitch,
  buntAt,
  classifyLaunch,
  forcedThrowOf,
  freshness,
  getsAway,
  guessArrival,
  hitsBatter,
  holdsTip,
  holdUp,
  hopOf,
  isStrike,
  isSurelyIn,
  keptShape,
  lateLook,
  measuredAttempt,
  picksHop,
  pitchAtPlate,
  type Pitcher3D,
  readRelease,
  readTime,
  ruleOnCheck,
  sweptSwingAt,
  swingAt,
  swungBat,
  throwPitch,
  umpireSeesStrike,
} from "../physics";
import {
  awardFirst,
  canRunOnStrikeThree,
  countAfter,
  errorsIn,
  type Hands,
  onlyCount,
  type PlayFact,
  ruleOnPlay,
  strikeout,
} from "../referee";
import { looksAtPitcher, pitchingToday } from "./pitchCondition";
import { callInfieldFly, handsOf, isRunnerHeld, type PlayStart, startPlay, stepPlay } from "./play";
import { isHeld, playerSeat } from "./seats";
import {
  batterId,
  batterNow,
  batterRatings,
  batting,
  dice,
  emit,
  fielding,
  go,
  pitcherNow,
  type Work,
} from "./work";

type At<A extends Phase["at"]> = Extract<Phase, { at: A }>;

/** The answer a person gave to the question that was open, used once. */
const takeChosen = (game: Game): Game["chosen"] => {
  const { chosen } = game;
  game.chosen = null;
  return chosen;
};

/** The pitcher picks a pitch. Stops when a person holds that seat. */
export const choosePitch = (work: Work): void => {
  const { game } = work;
  const pitcher = pitcherNow(game);
  let plan = takeChosen(game) as PitchPlan | null;
  if (!plan) {
    const seat = playerSeat(fielding(game), pitcher.id);
    if (isHeld(game, seat)) {
      const kinds = kindsOf(pitcher);
      game.open = {
        id: `q${game.nextEvent}`,
        kind: "pitch",
        seat,
        context: { batter: batterId(game), kinds },
        ifSilent: { kind: kinds[0]!, target: { x: 0, y: 0 } },
      };
      emit(work, { type: "asked", question: game.open });
      return;
    }
    const d = dice(game);
    const { balls, strikes, thrown } = game.now;
    plan = pitcherBrain(
      {
        balls,
        strikes,
        thrown,
        throws: pitcher.throws,
        bats: batSide(batterNow(game), pitcher),
        ratings: pitcher.ratings,
        arsenal: arsenalOf(pitcher),
      },
      {
        kind: d.chance("kind"),
        plan: d.chance("plan"),
        side: d.chance("side"),
        height: d.chance("height"),
      },
    );
  }
  go(work, { at: "delivery", plan });
};

const thrower = (game: Game): Pitcher3D => {
  const pitcher = pitcherNow(game);
  return {
    pitcherId: pitcher.id,
    throws: pitcher.throws,
    movement: pitcher.ratings.movement,
    heightCm: pitcher.heightCm,
    batterHeightCm: batterNow(game).heightCm,
    weather: game.setup.weather,
  };
};

// About the fraction of the original location error remaining after the batter tracks
// the first part of the delivery. Calibrated across full games. See
// docs/realism-game-balance.md. No second draw or adjustment after contact.
const REMAINING_ERROR = 0.54;

export const deliver = (work: Work, { plan }: At<"delivery">, physics?: BatPhysics): void => {
  const { game } = work;
  const pitcher = pitcherNow(game);
  const batter = batterNow(game);
  const team = game.now.teams[fielding(game)];
  const fresh = freshness(team, pitcher.ratings.stamina) * pitcherShape(pitcher);
  const today = pitchingToday(game.setup.seed, pitcher);
  const hitting = game.now.teams[batting(game)];
  const looks = looksAtPitcher(team, {
    turns: hitting.turns[batter.id] ?? 0,
    lineupSize: hitting.batting.length,
  });
  const eye = batterRatings(game);
  // His own arm throws it: release, speed and spin come from the forces that were worked out for it.
  const forced = physics && (plan.forced ?? forcedThrowOf(pitcher.id, plan.kind));
  const flight = throwPitch(
    forced ? { ...plan, forced } : plan,
    {
      pitcherId: physics ? pitcher.id : undefined,
      pitcher: today.arm,
      // Familiarity helps locate a release, without changing bat speed or the pitch itself.
      batter: { ...eye, contact: eye.contact + 3 * looks },
      sameSide: batSide(batter, pitcher) === pitcher.throws,
      fresh,
      tracking: physics ? REMAINING_ERROR : undefined,
      observer: physics ? { ...thrower(game), movement: today.movement } : undefined,
    },
    dice(game),
  );
  if (physics) {
    const sun = game.setup.weather?.sun;
    if (sun) readRelease(flight, sun, batSide(batter, pitcher), batter.heightCm);
  }
  team.thisHalf = (team.thisHalf ?? 0) + 1;
  team.pitches++;
  emit(work, { type: "pitch", pitcher: pitcher.id, batter: batterId(game), flight });
  const { going, bases } = game.now;
  if (going) {
    const from = bases.findIndex((r) => r?.id === going);
    emit(work, { type: "going", runner: going, to: from === 0 ? 2 : 3 });
  }
  go(work, { at: "flight", flight });
};

/** The batter swings or takes. Stops when a person holds that seat. */
export const chooseSwing = (work: Work, { flight }: At<"flight">, physics?: BatPhysics): void => {
  const { game } = work;
  const { now } = game;
  const batter = batterNow(game);
  const context = {
    kind: flight.kind,
    seen: flight.seen,
    arrives: readTime(flight),
    balls: now.balls,
    strikes: now.strikes,
    sign: now.order,
  };
  let swing = takeChosen(game) as SwingAnswer | null;
  if (!swing) {
    const seat = playerSeat(batting(game), batter.id);
    if (isHeld(game, seat)) {
      game.open = {
        id: `q${game.nextEvent}`,
        kind: "swing",
        seat,
        context,
        ifSilent: { swing: false },
      };
      emit(work, { type: "asked", question: game.open });
      return;
    }
    const d = dice(game);
    const strategy = now.style ?? now.teams[batting(game)].strategy;
    const ratings = batterRatings(game);
    const timing = guessArrival(flight, ratings, now.thrown, d);
    swing = batterBrain(context, strategy, timing, d.chance("eager"), ratings.contact);
    if (physics && swing.swing === true && flight.tracked) swing.aim = flight.tracked;
    if (swing.swing === true && holdsUp(context, strategy, lateLook(flight), d.chance("regret")))
      swing = { ...swing, swing: "check" };
  }
  go(work, { at: "plate", flight, swing, bunt: swing.swing === "bunt" });
};

const live = (
  work: Work,
  physics: BatPhysics | undefined,
  from: Omit<PlayStart, "flight" | "going">,
  flight: PitchFlight,
  rest: Pick<At<"live">, "count" | "decided" | "pitch">,
): void => {
  const { game } = work;
  const play = startPlay(
    game,
    dice(game),
    {
      ...from,
      flight: flight.arrives + (from.launch?.after ?? 0),
      going: game.now.going,
    },
    physics !== undefined,
    physics,
  );
  if (play.infieldFly) emit(work, { type: "infieldFly" });
  for (const out of play.outs) emit(work, { type: "out", out });
  go(work, { at: "live", play, ...rest });
};

/** The ball reaches the plate: a call, contact, or a pitch that hits the batter. */
export const atThePlate = (
  work: Work,
  { flight, swing, bunt }: At<"plate">,
  physics?: BatPhysics,
): void => {
  const { game } = work;
  const { now } = game;
  const d = dice(game);
  const batter = batterNow(game);
  const pitcher = pitcherNow(game);
  const side = batSide(batter, pitcher);
  const { balls, strikes } = now;
  let pitch: CalledPitch = { flight, call: "ball", correct: true };
  const catcher = now.teams[fielding(game)].fielders.C;
  const glove = playerOf(game.setup, fielding(game), catcher).ratings;
  const ratings = batterRatings(game);
  const strategy = now.style ?? now.teams[batting(game)].strategy;
  const byHand = isHeld(game, playerSeat(batting(game), batter.id));
  const protect = now.order === "protect";
  const by = { batter: ratings, side, strategy, strikes, protect, byHand };
  const answer: SwingAnswer =
    "at" in swing
      ? {
          ...swing,
          at: keep(swing.at, 4),
          ...(swing.shape && { shape: keptShape(swing.shape) }),
        }
      : swing;
  // A single plan drives the event and the ruling, even when nobody watches.
  const trial =
    answer.swing === true && physics?.measuredBat && physics.strike
      ? measuredAttempt(
          flight,
          thrower(game),
          answer,
          by,
          { ...batter.body, heightCm: batter.heightCm ?? batter.body?.heightCm },
          physics.measuredBat,
          { strike: physics.strike },
        )
      : undefined;
  const bat =
    physics && answer.swing === true && answer.shape
      ? trial
        ? trial.bat
        : swungBat(answer, by, d, thrower(game).batterHeightCm)
      : null;
  emit(work, { type: "swing", batter: batter.id, answer, ...(bat && { bat }) });
  let locationCorrect = true;
  const taken = (): "hitBatter" | "calledStrike" | "ball" => {
    if (hitsBatter(flight.spot, side)) return "hitBatter";
    const margin = physics ? pitchAtPlate(flight, thrower(game)).outsideBy : undefined;
    const strike = umpireSeesStrike(flight.spot, game.setup.umpires?.plate, d, margin);
    locationCorrect = strike === (margin === undefined ? isStrike(flight.spot) : margin <= 0);
    return strike ? "calledStrike" : "ball";
  };
  let check: CheckedSwing | undefined;
  const say = (
    call: Call,
    correct = true,
    more: { deflection?: Launch; tip?: true; unheld?: true } = {},
  ) => {
    pitch = { flight, call, correct };
    emit(work, {
      type: "call",
      call,
      count: { balls, strikes },
      correct,
      ...(check && { check }),
      ...more,
    });
  };
  const dead = (ruling: Ruling) => go(work, { at: "dead", ruling, play: null, pitch });

  let call: Exclude<Call, "inPlay" | "hitBatter">;
  let tipped = false;
  if (swing.swing === false || swing.swing === "check") {
    // The plate judges a clear offer before needing the location. Cache a take so
    // a denied appeal cannot trigger another look at the zone.
    let initial: ReturnType<typeof taken> | undefined;
    if (swing.swing === "check") {
      check = ruleOnCheck(
        holdUp(ratings, d),
        side,
        game.setup.umpires,
        d,
        () => (initial = taken()),
      );
    }
    const effective = check?.went ? "swingingStrike" : (initial ?? taken());
    if (effective === "hitBatter") {
      say(effective);
      return dead(awardFirst(now, batter.id, pitcher.id, "hitByPitch"));
    }
    call = effective;
    say(call, call === "swingingStrike" || locationCorrect);
  } else {
    const result =
      swing.swing === "bunt"
        ? buntAt(flight, ratings, d)
        : trial
          ? classifyLaunch(trial.velocity, trial.launch)
          : physics && answer.swing === true
            ? sweptSwingAt(flight, answer, by, d, physics, thrower(game))
            : swingAt(flight, swing, by, d);
    if (result.hit === "ball") {
      const { launch } = result;
      // In foul ground it is a foul or an out, and nobody knows which until it comes down.
      // Every physical contact has the same public event prefix. Announce
      // fair or foul only after an observed touch or the end of flight.
      const foul = !physics && battedPath(launch, 0, game.setup.weather).leaves?.how === "foul";
      if (physics || foul) pitch = { flight, call: "inPlay", correct: true };
      else say("inPlay");
      emit(work, { type: "contact", batter: batter.id, launch });
      return live(
        work,
        physics,
        { start: "contact", launch, batterRuns: true, bunt, away: null, outs: [] },
        flight,
        {
          count: foul ? { balls, strikes: Math.min(2, strikes + 1) } : null,
          decided: null,
          pitch,
        },
      );
    }
    tipped = result.hit === "tip" && d.chance("tip") < holdsTip(flight.spot, glove);
    if (tipped || result.hit === "miss") {
      call = "swingingStrike";
      say(call, true, tipped ? { tip: true } : {});
    } else {
      const { deflection } = result;
      call = "foul";
      const unheld = result.hit === "tip" && { unheld: true as const };
      say(call, true, { ...(deflection && { deflection }), ...unheld });
    }
  }

  const after = countAfter(now, call, bunt);
  if (after.ends === "walk") return dead(awardFirst(now, batter.id, pitcher.id, "walk"));
  const onBase = now.bases.some(Boolean);
  // One that hits him as he swings is a strike, and the ball is dead.
  const struck = call === "swingingStrike" && !tipped && hitsBatter(flight.spot, side);
  const isDead = call === "foul" || struck;
  const alive = !isDead && !tipped;
  const hop = physics?.flyBall ? hopOf(flight) : null;
  const away =
    alive && d.chance("away") < (hop ? 1 - picksHop(hop, glove) : getsAway(flight.spot, glove));
  const going = now.going !== null && !isDead;
  const count = after.ends ? null : { balls: after.balls, strikes: after.strikes };
  const start = away ? "loose" : "steal";
  // One that bounces first or is out of reach is on the pitcher.
  const far = Math.abs(flight.spot.x) > 1.7 || Math.abs(flight.spot.y) > 1.7;
  const loose = away ? (far || hop ? "wildPitch" : "passedBall") : null;
  const matters =
    away && (onBase || (after.ends === "strikeout" && canRunOnStrikeThree(now)) || going);
  const block =
    hop && matters
      ? blockPitch(physics!.flyBall!, flight, hop, {
          catcher: glove,
          heightCm: playerOf(game.setup, fielding(game), catcher).body?.heightCm,
          weather: game.setup.weather,
          dice: d,
        })
      : undefined;
  if (block) emit(work, { type: "blocked", by: catcher, ...block });
  const moving = { start, launch: null, bunt: false, away: loose, block } as const;

  if (after.ends === "strikeout") {
    if (away && canRunOnStrikeThree(now))
      return live(work, physics, { ...moving, batterRuns: true, outs: [] }, flight, {
        count,
        decided: "strikeout",
        pitch,
      });
    const out = strikeout(now, batter.id, catcher, 0);
    if (now.outs < 2 && ((away && onBase) || going))
      return live(work, physics, { ...moving, batterRuns: false, outs: out.outs }, flight, {
        count,
        decided: "strikeout",
        pitch,
      });
    return dead(out);
  }
  if ((away && onBase) || going)
    return live(work, physics, { ...moving, batterRuns: false, outs: [] }, flight, {
      count,
      decided: null,
      pitch,
    });
  dead(onlyCount(now, after.balls, after.strikes));
};

/** Nobody's hands change during a play, so they are worked out once. */
const known = new WeakMap<At<"live">["play"], { physical: boolean; hands: Hands }>();
const handsIn = (
  game: Game,
  play: At<"live">["play"],
  physical: boolean,
  physics?: BatPhysics,
): Hands => {
  const cached = known.get(play);
  if (cached?.physical === physical && cached.hands.physics === physics) return cached.hands;
  const hands = handsOf(game, physical);
  hands.physics = physics;
  if (physics?.bodyFor) {
    // Team-scoped IDs may repeat on opposing rosters. Only collect those
    // participating now. These lookups never become part of the saved play.
    for (const f of play.fielders) {
      const fit = playerOf(game.setup, fielding(game), f.id).body;
      if (fit) (hands.defenders ??= new Map()).set(f.id, physics.bodyFor(fit));
    }
    for (const r of play.runners) {
      const fit = playerOf(game.setup, batting(game), r.id).body;
      if (fit) (hands.runners ??= new Map()).set(r.id, physics.bodyFor(fit));
    }
  }
  known.set(play, { physical, hands });
  return hands;
};

/** One tick of a live ball, and the ruling once it is over. */
export const tickLive = (
  work: Work,
  phase: At<"live">,
  physical = false,
  physics?: BatPhysics,
): void => {
  const { game } = work;
  const { play, decided } = phase;
  const facts: PlayFact[] = [];
  const pop = physical && callInfieldFly(game, play);
  if (pop) {
    emit(work, { type: "infieldFly" });
    emit(work, { type: "out", out: pop });
  }
  const hands = handsIn(game, play, physical, physics);
  const over = stepPlay(play, hands, dice(game), facts, isRunnerHeld(game), physical);
  for (const fact of facts) emit(work, fact);
  if (!over) return;
  const { now, setup } = game;
  let { count, pitch } = phase;
  if (physical && play.start === "contact") {
    play.foul = play.over === "foul";
    count = play.foul ? { balls: now.balls, strikes: Math.min(2, now.strikes + 1) } : null;
  }
  if (play.foul || (physical && play.start === "contact")) {
    // Now it is known whether it was only a strike.
    const call = play.over === "foul" ? "foul" : "inPlay";
    pitch = { ...pitch, call };
    if (call === "inPlay") count = null;
    const { balls, strikes } = now;
    emit(work, { type: "call", call, count: { balls, strikes }, correct: true });
  }
  // A bunt that goes foul is a third strike like any other.
  const buntedOut = play.over === "foul" && countAfter(now, "foul", play.bunt).ends === "strikeout";
  const ruling = buntedOut
    ? strikeout(now, batterId(game), now.teams[fielding(game)].fielders.C, play.tick)
    : ruleOnPlay(play, now, setup.rules, batterId(game), count, decided, pitcherNow(game).id);
  if (buntedOut) for (const out of ruling.outs) emit(work, { type: "out", out });
  const steal = stealOf(play, now.going);
  go(work, {
    at: "dead",
    ruling,
    pitch,
    play: {
      away: gotSomewhere(play, steal?.runner) ? play.away : null,
      steal,
      // A third strike takes away the life that a drop would have given.
      errors: buntedOut ? [] : errorsIn(play, ruling.batter).map((e) => e.id),
      fieldedBy: play.fielders.find((f) => f.id === play.firstUp)?.spot ?? null,
      launch: play.launch,
      landing: play.landing,
      ...(isRobbed(play, setup, physics) && { robbed: true as const }),
      track: play.track,
    },
  });
};

/** Would it have gone over the fence if nobody had caught it? */
const isRobbed = (
  { caught, launch, landing }: At<"live">["play"],
  { weather }: Setup,
  physics?: BatPhysics,
): boolean =>
  caught &&
  launch !== null &&
  !isSurelyIn(...landing!, weather?.park) &&
  battedPath(launch, 0, weather, physics, { onGround: 0.5 }).leaves?.how === "fence";

/** A pitch that got away counts only when someone moved up on it, a stolen base aside. */
const gotSomewhere = (play: At<"live">["play"], stealing: PlayerId | undefined): boolean =>
  play.runners.some((r) => r.done !== "out" && r.touched > r.from + (r.id === stealing ? 1 : 0));

const stealOf = (play: At<"live">["play"], going: PlayerId | null) => {
  if (play.start === "contact" || !going) return null;
  const runner = play.runners.find((r) => r.id === going)!;
  const safe = runner.touched > runner.from;
  // Went back in time, or never had to finish: neither a steal nor caught.
  if (!safe && runner.done !== "out") return null;
  return { runner: going, to: (runner.from + 1) as 2 | 3, safe };
};
