import type { FieldView } from "../brains";
import { fielderBrain, readPlay, runnerBrain } from "../brains";
import type {
  Bag,
  Ballpark,
  FielderNow,
  FieldSpot,
  Game,
  GroundSpot,
  Launch,
  LivePlay,
  OutMade,
  PlayerId,
  RunnerNow,
  Side,
  Strategy,
} from "../contract";
import { clamp } from "../math";
import {
  armSpeed,
  batSide,
  FIELD_SPOTS,
  fieldSpeed,
  firstStep,
  hardMisses,
  isOutfield,
  mistakes,
  onField,
  playerOf,
  runSpeed,
} from "../people";
import type { Alignment, BatPhysics, OnTheMound } from "../physics";
import {
  ballAt,
  battedPath,
  type Block,
  blocksFrom,
  coverSpot,
  distance,
  forecastBall,
  freshness,
  HOME,
  insidePark,
  isFair,
  jumpOff,
  landingOf,
  LEG,
  loosePath,
  quicknessOf,
  readySpot,
  runnerSpot,
  slidePoint,
  TICKS,
  upAgain,
  WINDUP,
} from "../physics";
import type { Dice } from "../random";
import type { Hands, PlayFact } from "../referee";
import { endPlay, forcedTo, isInfieldFly, isPlayOver, running, tickPlay } from "../referee";
import { isHeld, playerSeat } from "./seats";
import { batterId, batterNow, batting, fielding, pitcherNow } from "./work";

/** Ticks between two looks at the field. */
const THINK = 5;
const TRACK = 5;
/** Seconds after the pitcher's first move at which a runner takes off. */
const JUMP = 0;
/** How much the jump differs from one try to the next, in seconds. */
const JUMP_LUCK = 0.24;
/** Metres off each base at which a stealing runner starts, and where the others are at contact. */
export const LEAD: Record<1 | 2 | 3, number> = { 1: 5.5, 2: 7.7, 3: 3 };
const SECOND_LEAD: Record<1 | 2 | 3, number> = { 1: 5.2, 2: 6.4, 3: 4.2 };

/**
 * What a team's strategy does on the bases: metres more or less of a lead to steal from, and
 * seconds less or more that its runners want to spare before they try for an extra base.
 */
export const RUNNING: Record<Strategy, { lead: number; dares: number }> = {
  aggressive: { lead: 0.35, dares: 0.12 },
  contact: { lead: 0.06, dares: 0.03 },
  balanced: { lead: 0, dares: 0 },
  power: { lead: -0.12, dares: -0.03 },
  patient: { lead: -0.25, dares: -0.08 },
};
/** The strategy is the manager's. A pinch hitter's own style is only for their bat. */
export const runningOf = (game: Game) => RUNNING[game.now.teams[batting(game)].strategy];

const alignment = (game: Game, from: Pick<PlayStart, "start" | "bunt">): Alignment => {
  const { now, setup } = game;
  const batter = playerOf(setup, batting(game), batterId(game));
  const [mine, theirs] = [now.score[batting(game)], now.score[fielding(game)]];
  const [first, second, third] = now.bases;
  // A race to a bag has to look the same in the forecast, whatever the score.
  const race = from.start !== "contact";
  return {
    bats: batSide(batter, pitcherNow(game)),
    power: batter.ratings.power,
    shift: now.teams[fielding(game)].shift,
    outs: race ? 1 : now.outs,
    onFirst: first !== null,
    onSecond: second !== null,
    onThird: third !== null,
    runMatters:
      !race && now.inning >= setup.rules.innings - 2 && (mine === theirs || mine === theirs - 1),
    bunt: from.bunt,
  };
};

/** Where everyone in the field waits for the next pitch. They come in for a bunt only once they see it. */
export const readySpots = (game: Game): Record<FieldSpot, readonly [number, number]> => {
  const by = alignment(game, { start: "contact", bunt: false });
  return Object.fromEntries(
    FIELD_SPOTS.map((spot) => [spot, spotAt(spot, by, null, game.setup.weather?.park)]),
  ) as Record<FieldSpot, readonly [number, number]>;
};

const spotAt = (
  spot: FieldSpot,
  by: Alignment,
  going: Bag | null,
  park?: Ballpark,
): readonly [number, number] => {
  const ready = readySpot(spot, by);
  const [x, z] = park?.fence ? insidePark(ready, park) : ready;
  if (going === 2 && spot === (by.bats === "R" ? "2B" : "SS")) {
    // On his way since the pitcher moved.
    const [bx, bz] = coverSpot(2);
    return [bx + (x - bx) * 0.25, bz + (z - bz) * 0.25];
  }
  if (going === 3 && spot === "3B") return coverSpot(3);
  return [x, z];
};

export interface PlayStart {
  start: LivePlay["start"];
  launch: Launch | null;
  /** Seconds from release to the plate, for runners who left with the pitch. */
  flight: number;
  going: PlayerId | null;
  /** A pitch in the dirt that the catcher went down for. */
  block?: Block;
  batterRuns: boolean;
  bunt: boolean;
  away: LivePlay["away"];
  outs: OutMade[];
}

const activePlayer = (game: Game, side: Side, id: PlayerId, physical: boolean) => {
  const player = playerOf(game.setup, side, id);
  if (!physical) return player;
  const team = game.now.teams[side];
  const ready = team.fielders.P === id ? freshness(team.pitches, player.ratings.stamina) : 1;
  return onField(player, physical, team.turns[id], ready);
};

export const startPlay = (
  game: Game,
  dice: Dice,
  from: PlayStart,
  physical = false,
  physics?: BatPhysics,
): LivePlay => {
  const { setup, now } = game;
  const [off, def] = [batting(game), fielding(game)];
  const style = runningOf(game);
  const runner = (id: PlayerId, base: 0 | 1 | 2 | 3): RunnerNow => {
    const player = activePlayer(game, off, id, physical);
    const speed = runSpeed(player) * (1 + dice.normal("legs", id) * 0.02);
    const quick = quicknessOf(player.body);
    const goes = id === from.going;
    let along = base === 0 ? 0 : base * LEG + (goes ? LEAD[base] + style.lead : SECOND_LEAD[base]);
    let pace = 0;
    if (goes) {
      // Left on the pitcher's first move, after a jump.
      const jump = JUMP + clamp(dice.normal("jump", id), -2.5, 2.5) * JUMP_LUCK;
      const start = jumpOff(WINDUP + from.flight - jump, speed, quick);
      along += start.ran;
      pace = start.pace;
    }
    const left = base === 0 && batSide(batterNow(game), pitcherNow(game)) === "L" ? 0.1 : 0;
    const waits =
      base === 0
        ? 0.36 - left + clamp(dice.normal("box", id), -2, 2) * 0.05
        : from.start === "loose"
          ? 0.35
          : 0.15;
    const starts = goes ? 0 : Math.max(1, Math.round(waits * TICKS));
    return {
      ...{ id, from: base, touched: base, along, pace, speed, quick, starts },
      ...{ mustReturn: false, done: null },
    };
  };
  const runners: RunnerNow[] = [];
  for (const base of [3, 2, 1] as const) {
    const on = now.bases[base - 1];
    if (on) runners.push(runner(on.id, base));
  }
  const batter = batterId(game);
  if (from.batterRuns) runners.push(runner(batter, 0));
  const goingTo = from.going ? ((runners.find((r) => r.id === from.going)!.from + 1) as Bag) : null;
  const by = alignment(game, from);
  const fielders = FIELD_SPOTS.map((spot): FielderNow => {
    const id = now.teams[def].fielders[spot];
    const player = activePlayer(game, def, id, physical);
    const stands = spotAt(
      spot,
      by,
      from.start === "steal" ? goingTo : null,
      physical ? setup.weather?.park : undefined,
    );
    const block = spot === "C" ? from.block : undefined;
    const [x, z] = block ? blocksFrom(block, stands) : stands;
    return {
      id,
      spot,
      x,
      z,
      vx: 0,
      vz: 0,
      ran: 0,
      lunge: null,
      speed: fieldSpeed(player),
      quick: quicknessOf(player.body),
      arm: armSpeed(player, spot),
      busyUntil:
        from.start === "steal"
          ? 0
          : block
            ? upAgain(block)
            : Math.max(
                2,
                Math.round((firstStep(player, spot) + dice.normal("react", spot) * 0.03) * TICKS),
              ),
    };
  });
  const catcher = now.teams[def].fielders.C;
  const batted = from.launch
    ? battedPath(from.launch, 0, setup.weather, physics, {
        onGround: ON_GROUND,
        pitcher: onTheMound(game),
      })
    : null;
  const play: LivePlay = {
    tick: 0,
    start: from.start,
    away: from.away,
    going: from.going,
    launch: from.launch,
    landing: batted && landingOf(batted),
    foul: !physical && batted?.leaves?.how === "foul",
    bunt: from.bunt,
    ...(style.dares !== 0 && { dares: style.dares }),
    ball: batted
      ? { mode: "batted", path: batted }
      : from.start === "steal"
        ? { mode: "held", by: catcher, since: 0 }
        : {
            mode: "loose",
            path:
              from.block?.path ??
              loosePath(
                dice.normal("away") * 0.6,
                4 + 7 * dice.chance("far"),
                0,
                undefined,
                physical ? setup.weather?.park : undefined,
                physics,
              ),
          },
    fielders,
    runners,
    outsBefore: now.outs,
    outs: from.outs,
    scored: [],
    reached: [],
    firstUp: null,
    handled: from.start === "steal" ? [catcher] : [],
    errors: [],
    caught: false,
    infieldFly: false,
    over: null,
    throws: 0,
    quiet: 0,
    control: {},
    intents: {},
    track: setup.tracks
      ? {
          every: TRACK,
          from: 0,
          slides: [],
          who: [...fielders, ...runners].map((p) => p.id),
          rows: [],
        }
      : null,
  };
  if (
    !physical &&
    play.ball.mode === "batted" &&
    !play.foul &&
    isInfieldFly(now, from.launch!, distance(HOME, play.landing!), from.bunt)
  ) {
    play.infieldFly = true;
    play.runners[play.runners.length - 1]!.done = "out";
    play.outs.push({ id: batter, how: "infieldFly", credit: [nearest(play)], at: null, tick: 0 });
  }
  return play;
};

/** The infielder under an infield fly gets the out. */
const nearest = (play: LivePlay): PlayerId => {
  const { ball } = play;
  const landing =
    ball.mode === "held" ? { x: 0, z: 0 } : ballAt(ball.path, Math.floor(ball.path.lands));
  return nearestTo(play, [landing.x, landing.z]);
};

/** At the first settled look, call an infield fly if fair from observed
 * flight. The umpire can't see a future landing, bad hop or glove error. */
export function callInfieldFly(game: Game, play: LivePlay) {
  const { ball, launch, tick } = play;
  if (
    tick !== Math.round(0.6 * TICKS) ||
    play.infieldFly ||
    !launch ||
    launch.angle <= 45 ||
    ball.mode !== "batted" ||
    play.bunt ||
    game.now.outs >= 2 ||
    !game.now.bases[0] ||
    !game.now.bases[1]
  )
    return;
  const at = ballAt(ball.path, tick);
  if (at.landed) return;
  const projected = forecastBall(ball.path, tick, "batted", game.setup.weather?.park);
  const spot = landingOf(projected);
  if (!isFair(spot) || !isInfieldFly(game.now, launch, distance(HOME, spot), play.bunt)) return;
  const batter = play.runners.find((r) => r.from === 0 && !r.done);
  if (!batter) return;
  play.infieldFly = true;
  batter.done = "out";
  const out: OutMade = {
    id: batter.id,
    how: "infieldFly",
    credit: [nearestTo(play, spot)],
    at: null,
    tick,
  };
  play.outs.push(out);
  return out;
}

const nearestTo = (play: LivePlay, spot: GroundSpot): PlayerId => {
  const far = (f: FielderNow) => distance([f.x, f.z], spot);
  return play.fielders
    .filter((f) => !isOutfield(f.spot))
    .reduce((best, f) => (far(f) < far(best) ? f : best)).id;
};

const viewOf = (play: LivePlay, park?: Ballpark, physical = false, hands?: Hands): FieldView => {
  const runners = running(play);
  const forced: Record<PlayerId, Bag> = {};
  for (const r of runners) {
    const bag = forcedTo(play, r);
    if (bag) forced[r.id] = bag;
  }
  const { ball } = play;
  return {
    park,
    physical,
    reference: hands?.physics?.body,
    support: hands?.defenders,
    tick: play.tick,
    outs: play.outsBefore + play.outs.length,
    caught: play.caught,
    throws: play.throws,
    going: play.going,
    bunt: play.bunt,
    dares: play.dares ?? 0,
    // Whether a throw is off line is not something anyone can see yet.
    ball: ball.mode === "thrown" ? { mode: "thrown", path: ball.path, to: ball.to } : ball,
    fielders: play.fielders,
    runners,
    forced,
    intents: play.intents,
  };
};

const think = (
  play: LivePlay,
  held: (id: PlayerId) => boolean,
  facts: PlayFact[],
  park?: Ballpark,
  physical = false,
  hands?: Hands,
): void => {
  const view = viewOf(play, park, physical, hands);
  const read = readPlay(view);
  const intents: LivePlay["intents"] = {};
  for (const f of play.fielders)
    intents[f.id] = play.control[f.id]?.intent ?? fielderBrain(view, read, f.id);
  for (const r of view.runners)
    intents[r.id] = play.control[r.id]?.intent ?? runnerBrain(view, read, r.id, held(r.id));
  for (const [by, intent] of Object.entries(intents)) {
    // Told once, when the player makes up their mind.
    if (play.control[by] || !("why" in intent) || !intent.why) continue;
    const before = play.intents[by];
    if (before && "why" in before && before.do === intent.do) continue;
    facts.push({ type: "chose", by, what: intent.do, why: intent.why, tick: play.tick });
  }
  play.intents = intents;
};

const ballSpot = (play: LivePlay): [number, number, number] => {
  const { ball } = play;
  if (ball.mode === "held") {
    const f = play.fielders.find((one) => one.id === ball.by)!;
    return [f.x, 1.2, f.z];
  }
  const at = ballAt(ball.path, play.tick);
  return [at.x, at.height, at.z];
};

const sample = (play: LivePlay): void => {
  const { tick, track } = play;
  if (!track) return;
  for (const runner of play.runners) {
    const slide = runner.slide;
    if (!slide) continue;
    const slides = (track.slides ??= []);
    const { bag, start, kind, way, contact, lost, retouch } = slide;
    let record = slides.find((s) => s.runner === runner.id && s.start === start);
    if (!record) {
      record = { runner: runner.id, bag, start, kind, way, points: [] };
      slides.push(record);
    }
    const [sx, sz] = slidePoint(slide);
    const x = Math.round(sx * 100),
      z = Math.round(sz * 100);
    const last = record.points.at(-1);
    if (!last || x !== last[1] || z !== last[2] || record.retouch !== retouch) {
      // Hold still until the reach-back starts, even when replay interpolates.
      if (last && tick > last[0] + 1) record.points.push([tick - 1, last[1], last[2]]);
      record.points.push([tick, x, z]);
    }
    if (contact !== undefined) record.contact = contact;
    if (lost !== undefined) record.lost = lost;
    if (retouch !== undefined) record.retouch = retouch;
  }
  if (tick % track.every !== 0) return;
  const cm = (metres: number) => Math.round(metres * 100);
  if (track.rows.length === 0) track.from = tick;
  track.rows.push([
    ...play.fielders.flatMap((f) => [cm(f.x), cm(f.z)]),
    ...play.runners.flatMap((r) => {
      const [x, z] = runnerSpot(r);
      return [cm(x), cm(z)];
    }),
    ...ballSpot(play).map(cm),
  ]);
};

/** The pitcher as somebody whom a batted ball can strike. */
const onTheMound = (game: Game): OnTheMound => {
  const { throws, heightCm } = pitcherNow(game);
  return { throws, heightCm };
};

const nobody = () => false;

/** Seconds on the ground that are worked out at first. Most balls are in a glove by then. */
const ON_GROUND = 3;
/** Ticks before the end of an unfinished path at which the rest is worked out. */
const AHEAD = 10;
/** The same launch gives the same path again, only longer, so nothing that happened changes. */
const followBall = (
  { ball, launch, tick }: LivePlay,
  { physics, weather, pitcher }: Hands,
): void => {
  if (ball.mode !== "batted" || !ball.path.goesOn || !launch) return;
  const { startTick, points } = ball.path;
  if (tick + AHEAD >= startTick + points[points.length - 1]![0])
    ball.path = battedPath(launch, startTick, weather, physics, { pitcher });
};

/** One tick: look, decide, move, rule. True when the play is over. */
export const stepPlay = (
  play: LivePlay,
  hands: Hands,
  dice: Dice,
  facts: PlayFact[],
  held: (id: PlayerId) => boolean = nobody,
  physical = false,
): boolean => {
  followBall(play, hands);
  if (play.tick === 0) sample(play);
  if (play.tick % THINK === 0) think(play, held, facts, hands.weather?.park, physical, hands);
  const news = tickPlay(play, hands, dice, facts, physical);
  const over = isPlayOver(play, facts);
  if (over) endPlay(play, facts);
  else if (news) think(play, held, facts, hands.weather?.park, physical, hands);
  sample(play);
  return over;
};

/** Chance of a mistake with the glove or the arm, by fielder. */
export const handsOf = (game: Game, physical = false): Hands => {
  const def = fielding(game);
  const hands: Hands = { drop: {}, wild: {}, hard: {}, pitcher: onTheMound(game) };
  if (physical && game.setup.weather) hands.weather = game.setup.weather;
  if (physical && game.setup.umpires) hands.umpires = game.setup.umpires;
  for (const spot of FIELD_SPOTS) {
    const player = activePlayer(game, def, game.now.teams[def].fielders[spot], physical);
    const { drop, wild } = mistakes(player, spot);
    if (hands.weather?.sun && player.heightCm !== undefined)
      (hands.heights ??= {})[player.id] = player.heightCm;
    hands.drop[player.id] = drop;
    hands.wild[player.id] = wild;
    hands.hard[player.id] = hardMisses(player);
  }
  return hands;
};

/** Is a person holding this runner's seat? */
export const isRunnerHeld =
  (game: Game) =>
  (id: PlayerId): boolean =>
    isHeld(game, playerSeat(batting(game), id));
