import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { BASES, fenceDistance, FIRST } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { handPoint, sampleActor, sampleRoot, turnBy } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { recordedPlay } from "@test/helpers/recordedGame";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { samplePair } from "../timeline/samples.testHelper";
import type { Stage } from "../timeline/stage";
import { holdsRunner, stageAfter } from "../timeline/stage";
import { degreesBetween, distance, isShown, jointsOf, label, segmentAt } from "./games.testHelper";
import type { Touch } from "./touching.testHelper";
import { touchesIn } from "./touching.testHelper";

/** Set to look at other games than usual, as in the other broadcast tests. */
const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
const STEP = 1 / 30;
const THROWS = /^(?:field_throw|field_toss|catcher_throw|warmup_throw)$/;
const INFIELD = new Set(["P", "1B", "2B", "3B", "SS"]);

const throws: { where: string; motion: string; crouched: boolean; low: number; rise: number }[] =
  [];
/** The catcher's throws back to the pitcher. */
const lobs: { who: string; motion: string; runners: boolean; hips: number }[] = [];
const unassisted: { where: string; toBag: number; offBag: number; fastest: number }[] = [];
const turns: { where: string; onBag: number; fastest: number; crossed: number }[] = [];

/** Metres by which the right foot is to the left of the left one, and the way the hips face. */
const hipsAt = (track: ActorTrack, t: number): { crossed: number; yaw: number } => {
  const { pose, root } = sampleActor(track, t);
  const { foot_l: left, foot_r: right, thigh_l: l, thigh_r: r } = jointsOf(pose);
  const [x, z] = [l[0] - r[0], l[2] - r[2]];
  const wide = Math.hypot(x, z);
  return {
    crossed: ((right[0] - left[0]) * x + (right[2] - left[2]) * z) / wide,
    yaw: root.yaw + Math.atan2(-z, x),
  };
};
/** Degrees a second, over three pictures, so that one uneven step does not count. */
const fastestTurn = (yaws: number[]): number =>
  Math.max(...yaws.slice(3).map((yaw, n) => Math.abs(degreesBetween(yaws[n], yaw)) / (3 * STEP)));
const moments = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(2, Math.floor((to - from) / STEP)) }, (_, n) => from + n * STEP);

/** First basemen on their way to the bag for a throw, until it gets there. */
const measureTurns = (script: PlayScript, track: ActorTrack): void => {
  const { ball, thrownAt } = script;
  if (track.role !== "1B" || !thrownAt) return;
  ball.forEach((part) => {
    if (part.kind !== "held" || part.by !== "1B" || part.t0 < thrownAt) return;
    const thrower = ball.findLast((one) => one.kind === "held" && one.t1 < part.t0 - 0.1);
    if (thrower?.kind !== "held" || thrower.by === "1B" || thrower.t1 < thrownAt + 0.3) return;
    // Not here: who starts a double play himself has little more than a second to get back.
    if (
      ball.some(
        (one) => one.kind === "held" && one.by === "1B" && one.t0 > thrownAt && one.t1 < thrower.t1,
      )
    )
      return;
    if (distance(sampleRoot(track, part.t0).at, FIRST) > 1.5) return;
    if (turns.some(({ where }) => where.startsWith(`#${script.event.seq} `))) return;
    const times = moments(thrownAt + 0.2, part.t0);
    const yaws = times.map((t) => hipsAt(track, t).yaw);
    // Side steps carry the body themselves: their path stands still, but he does not.
    const still = times.map(
      (t) => sampleRoot(track, t).speed < 0.4 && segmentAt(track, t).motion !== "field_shuffle",
    );
    let onBag = 0;
    let run = 0;
    yaws.slice(1).forEach((yaw, n) => {
      run = still[n] ? run + degreesBetween(yaws[n], yaw) : 0;
      onBag = Math.max(onBag, Math.abs(run));
    });
    turns.push({
      where: label(script, track.role, part.t0),
      onBag,
      fastest: fastestTurn(yaws),
      crossed: Math.max(...times.map((t) => hipsAt(track, t).crossed)),
    });
  });
};

/** Metres between a first baseman's way to a throw he catches and to the same one if he misses it. */
const apart: { where: string; metres: number }[] = [];
const measureApart = (script: PlayScript, event: PlayEvent, stage: Stage | null): void => {
  if (event.kind !== "pitch" || event.result !== "ground_out" || !event.recorded?.track) return;
  const { steps } = event.recorded;
  const thrown = steps.findIndex((step) => step.type === "threw" && step.to === 1);
  const at = steps.findIndex((step, i) => i > thrown && step.type === "fielded");
  const [throwing, caught] = [steps[thrown], steps[at]];
  const held = script.ball.find(
    (part) => part.kind === "held" && part.by === "1B" && part.t0 > script.thrownAt! + 0.3,
  );
  if (throwing?.type !== "threw" || caught?.type !== "fielded" || !held) return;
  const { n, pitchNo, by, effort, tick } = caught;
  const missed = { type: "misplayed", n, pitchNo, effort, tick } as const;
  // Past his glove, or thrown away, which the engine puts down to the thrower.
  for (const instead of [
    { ...missed, by, how: "drop", untouched: true } as const,
    { ...missed, by: throwing.by, how: "throw" } as const,
  ]) {
    const twin = structuredClone(event);
    twin.recorded!.steps[at] = instead;
    const other = buildPlayScript(twin, { stage, pacing: "realistic", movement: currentMovement });
    const [one, two] = [script, other].map(
      ({ actors }) => actors.find(({ role }) => role === "1B")!,
    );
    // From the reach on the ball itself is seen to go wide.
    const { catch: reach = 0 } = getMotionInfo("field_stretch_first").markers;
    const metres = moments(script.thrownAt!, held.t0 - reach - 0.1).map((t) =>
      distance(sampleRoot(one, t).at, sampleRoot(two, t).at),
    );
    const where = `${label(script, "1B", held.t0)} ${instead.how}`;
    apart.push({ where, metres: Math.max(...metres) });
  }
};

const measureThrows = (script: PlayScript, track: ActorTrack): void => {
  const { event } = script;
  // After a dive the engine has somebody throw from the knees when there is no time to get up.
  const steps = event.kind === "pitch" ? event.recorded?.steps : undefined;
  const kneeling = steps?.some((step) => step.type === "threw" && step.fromKnees);
  track.segments.forEach(({ motion, t0, offset, t1 }, i) => {
    if (!THROWS.test(motion)) return;
    const release = t0 - offset + (getMotionInfo(motion).markers.release ?? 0);
    if (release > t1 || (kneeling && motion === "field_throw")) return;
    const hips = (t: number): number => sampleActor(track, t).pose.pelvis[1];
    const span = (from: number, to: number): number[] =>
      Array.from({ length: Math.round((to - from) / STEP) + 1 }, (_, n) => hips(from + n * STEP));
    const before = span(release - 1.8, release);
    const crouched = /^catcher_/.test(track.segments[i - 1]?.motion ?? "");
    throws.push({
      where: label(script, track.role, release),
      motion,
      crouched,
      // A throw to a bag cannot wait until somebody stands; a toss to the mound can.
      low: Math.min(
        ...span(release - (crouched && motion !== "catcher_throw" ? 0.6 : 0.15), release + 0.3),
      ),
      rise: Math.max(...before.slice(3).map((y, n) => (y - before[n]) / (3 * STEP))),
    });
  });
};

const measureLobs = (script: PlayScript, track: ActorTrack): void => {
  if (track.role !== "C") return;
  for (const { motion, t0, offset } of track.segments) {
    if (!/^(?:field_toss|catcher_toss_.*)$/.test(motion)) continue;
    const release = t0 - offset + getMotionInfo(motion).markers.release!;
    lobs.push({
      who: `${track.playerId}`,
      motion,
      runners: script.event.before.baseLayout.some(Boolean),
      hips: sampleActor(track, release).pose.pelvis[1],
    });
  }
};

/** Metres the catcher's hips jump from the last picture of one play to the first of the next. */
const seams: { where: string; jump: number }[] = [];
const measureSeam = (script: PlayScript, before: PlayScript | null): void => {
  const [then, now] = [before, script].map((one) => one?.actors.find(({ role }) => role === "C"));
  if (!before || !then || !now || then.playerId !== now.playerId) return;
  const hips = (track: ActorTrack, t: number): number => sampleActor(track, t).pose.pelvis[1];
  seams.push({
    where: label(script, "C", 0),
    jump: Math.abs(hips(now, 0) - hips(then, before.duration)),
  });
};

/** Infielders who take the ball to a bag themselves, and then step off it. */
const measureUnassisted = (script: PlayScript, track: ActorTrack): void => {
  const got = script.ball.find((part) => part.kind === "held" && part.t0 > (script.thrownAt ?? 0));
  if (got?.kind !== "held" || got.by !== track.role || !INFIELD.has(track.role)) return;
  const { segments } = track;
  const off = segments.findIndex(({ motion, t0 }) => motion === "field_shuffle" && t0 > got.t0);
  const run = segments.slice(0, Math.max(0, off)).findLast(({ motion }) => motion !== "stand");
  if (!run || run.t0 < got.t0 || !/^(?:run|jog)$/.test(run.motion)) return;
  const { t0, t1 } = segments[off];
  const { at } = sampleRoot(track, t0);
  if (!BASES.some((bag) => distance(bag, at) < 1.3)) return;
  const times = moments(got.t0, t0);
  unassisted.push({
    where: label(script, track.role, got.t0),
    toBag: Math.max(...times.map((t) => hipsAt(track, t).crossed)),
    offBag: Math.max(...moments(t0, t1).map((t) => hipsAt(track, t).crossed)),
    fastest: fastestTurn(times.map((t) => hipsAt(track, t).yaw)),
  });
};

/** With the ball and body physics of the game people play. */
const playsOf = async (seed: number): Promise<PlayEvent[]> => {
  const game = startEngineGame(seed, {}, await loadGameEngine());
  const all = new Map<number, PlayEvent>();
  game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
  return [...all.values()].sort((a, b) => a.seq - b.seq);
};
const draw = (event: PlayEvent, stage: Stage | null): PlayScript =>
  buildPlayScript(event, { stage, pacing: "realistic", movement: currentMovement });

/** Every play of a game, as the ballpark would show it. */
const measure = async (
  seed: number,
  look: (script: PlayScript, event: PlayEvent, stage: Stage | null) => void,
): Promise<void> => {
  let stage: Stage | null = null;
  for (const event of await playsOf(seed)) {
    const script = draw(event, stage);
    look(script, event, stage);
    stage = stageAfter(script);
    await takeTurn();
  }
};

/** Whoever takes a ball to the bag himself has it and doesn't throw it. */
const isKept = (event: PlayEvent): boolean => {
  const steps = (event.kind === "pitch" && event.recorded?.steps) || [];
  const got = steps.findIndex(({ type }) => type === "fielded");
  return got >= 0 && steps[got + 1]?.type !== "threw";
};
/** Draws only the plays in which it can happen, each after the one before it. */
const measureKept = async (seed: number): Promise<void> => {
  const plays = await playsOf(seed);
  for (const [i, event] of plays.entries()) {
    if (!isKept(event)) continue;
    const script = draw(event, i > 0 ? stageAfter(draw(plays[i - 1], null)) : null);
    script.actors.forEach((track) => measureUnassisted(script, track));
    await takeTurn();
  }
};

/** Checks of other kinds that look at the same two games. */
const watchers: ((script: PlayScript, event: PlayEvent, index: number) => void)[] = [];

beforeAll(async () => {
  for (const seed of [6, 37].map((game) => game + OTHER_GAMES)) {
    let before: PlayScript | null = null;
    let index = 0;
    await measure(seed, (script, event, stage) => {
      for (const watch of watchers) watch(script, event, index);
      index++;
      measureSeam(script, before);
      before = script;
      measureApart(script, event, stage);
      script.actors.forEach((track) => {
        measureThrows(script, track);
        measureLobs(script, track);
        measureTurns(script, track);
        measureUnassisted(script, track);
      });
    });
  }
  // Balls taken to the bag are rare: a few games more, and on until there are enough.
  for (let game = 1; game < 5 || (game < 20 && unassisted.length < 4); game++)
    await measureKept(game + OTHER_GAMES);
}, 400_000);

it("has everybody on their feet for a throw, but for the catcher's lob to the mound", () => {
  expect(throws.filter(({ motion }) => motion === "field_toss").length).toBeGreaterThan(40);
  expect(throws.filter(({ motion }) => motion === "catcher_throw").length).toBeGreaterThan(10);
  expect(throws.filter(({ low }) => low < 0.76)).toEqual([]);
});

it("has the catcher lob it back from down there, in his own way", () => {
  const down = lobs.filter(({ motion }) => motion !== "field_toss");
  // Each has his own habit, and these are only a few catchers: lob.test.ts counts a league of them.
  expect(down.length / lobs.length).toBeGreaterThan(0.3);
  expect(down.filter(({ hips }) => hips > 0.65)).toEqual([]);
  for (const catcher of new Set(down.map(({ who }) => who)))
    expect(new Set(down.filter(({ who }) => who === catcher).map((lob) => lob.motion)).size).toBe(
      1,
    );
});

it("finds the catcher as the last play left him", () => {
  expect(seams.length).toBeGreaterThan(300);
  expect(seams.filter(({ jump }) => jump > 0.1)).toEqual([]);
});

it("has the catcher get up no faster than legs can push", () => {
  const fromCrouch = throws.filter(({ crouched }) => crouched);
  expect(fromCrouch.length).toBeGreaterThan(40);
  // Popping up for a throw to a bag is quicker than getting up to toss the ball back.
  const most = (motion: string): number => (motion === "catcher_throw" ? 2 : 1.2);
  expect(fromCrouch.filter(({ motion, rise }) => rise > most(motion))).toEqual([]);
});

it("keeps the legs of an infielder who takes it to the bag himself from crossing", () => {
  expect(unassisted.length).toBeGreaterThan(2);
  const crossed = unassisted.map(({ toBag }) => toBag).sort((a, b) => a - b);
  // Round a bend one foot comes down just past the other.
  expect(crossed[Math.floor(crossed.length / 2)]).toBeLessThan(0.35);
  // With the bag behind him he sets off with one long step across; stepping off the bag does not.
  expect(unassisted.filter(({ toBag }) => toBag > 0.8)).toEqual([]);
  expect(unassisted.filter(({ offBag }) => offBag > 0.1)).toEqual([]);
  expect(unassisted.filter(({ fastest }) => fastest > 750)).toEqual([]);
});

it("has the first baseman come round to the throw on the way in, not by spinning on the bag", () => {
  expect(turns.length).toBeGreaterThan(10);
  expect(turns.filter(({ onBag }) => onBag > 120)).toEqual([]);
  // In eight games nobody got past 403. One in five was above 480 before, and one at 727.
  expect(turns.filter(({ fastest }) => fastest > 450)).toEqual([]);
  expect(turns.filter(({ crossed }) => crossed > 0.35)).toEqual([]);
});

it("has the first baseman come for a throw the same way whether he will catch it or not", () => {
  expect(apart.length).toBeGreaterThan(20);
  expect(apart.filter(({ metres }) => metres > 0.05)).toEqual([]);
});

describe("room at the bags", () => {
  /*
   * Reported: a hitter with a double stood inside the second baseman. The engine sends whoever covers
   * a bag to the middle of it, where the runner goes as well.
   */

  const FIELDERS = /^(?:P|C|1B|2B|3B|SS)$/;
  const RUNNERS = /^(?:batter|runner_\d)$/;
  /** Reaching for the ball, for a runner or for the bag, people do get this close. */
  const REACHES = new Set<MotionName>([
    "field_stretch_first",
    "field_target",
    "field_tag",
    "field_pivot",
  ]);
  /** Metres from middle to middle within which one body is in the other. */
  const INSIDE = 0.5;
  const STEP = 0.05;

  interface Meeting {
    where: string;
    seconds: number;
  }

  const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
  const GAMES = [6, 37].map((seed) => seed + OTHER_GAMES);
  const meetings: Meeting[] = [];
  /** Degrees the first baseman who held a runner turns on his way after a hit. */
  const turns: { where: string; degrees: number }[] = [];
  const holding: { where: string; toRunner: number; toBag: number }[] = [];

  const meet = (script: PlayScript, runner: ActorTrack, fielder: ActorTrack): Meeting[] => {
    let seconds = 0;
    let first = 0;
    for (let t = 0; t < script.duration; t += STEP) {
      if (!isShown(runner, t) || !isShown(fielder, t)) continue;
      if (REACHES.has(segmentAt(fielder, t).motion)) continue;
      if (distance(sampleRoot(runner, t).at, sampleRoot(fielder, t).at) >= INSIDE) continue;
      if (!seconds) first = t;
      seconds += STEP;
    }
    const where = `${label(script, runner.role, first)} and ${fielder.role}`;
    return seconds ? [{ where, seconds }] : [];
  };

  /** Metres from the bag at which whoever took the ball there himself steps off again. */
  const steppingOff: { where: string; metres: number }[] = [];
  const measureSteppingOff = (script: PlayScript): void =>
    script.actors.forEach((track) => {
      const { t0: got = Infinity } =
        script.ball.find((part) => part.kind === "held" && part.t0 > (script.thrownAt ?? 0)) ?? {};
      const off = track.segments.find(({ motion, t0 }) => motion === "field_shuffle" && t0 > got);
      const caught = script.ball.findLast(({ kind, t0 }) => kind === "held" && t0 < (off?.t0 ?? 0));
      if (!off || caught?.t0 !== got || caught.kind !== "held" || caught.by !== track.role) return;
      const { at } = sampleRoot(track, off.t0);
      const metres = Math.min(...BASES.map((bag) => distance(bag, at)));
      steppingOff.push({ where: label(script, track.role, off.t0), metres });
    });

  const isBatted = (event?: PlayEvent): boolean =>
    event?.kind === "pitch" && event.outcome === "in_play";

  /** Shows a whole game, or only its batted balls, each after the play it starts from. */
  const showGame = async (
    seed: number,
    look?: (script: PlayScript, event: PlayEvent) => void,
  ): Promise<void> => {
    const game = startEngineGame(seed, {}, await loadGameEngine());
    const all = new Map<number, PlayEvent>();
    game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
    let stage: Stage | null = null;
    const events = [...all.values()].sort((a, b) => a.seq - b.seq);
    for (const [i, event] of events.entries()) {
      if (!look && !isBatted(event) && !isBatted(events[i + 1])) {
        stage = null;
        continue;
      }
      await takeTurn();
      const script = buildPlayScript(event, {
        stage,
        pacing: "realistic",
        movement: currentMovement,
      });
      stage = stageAfter(script);
      measureSteppingOff(script);
      look?.(script, event);
    }
  };

  watchers.push((script, event) => {
    measureSteppingOff(script);
    // A pickoff is a tag from start to finish.
    if (event.kind === "pickoff") return;
    const runners = script.actors.filter(({ role }) => RUNNERS.test(role));
    const fielders = script.actors.filter(({ role }) => FIELDERS.test(role));
    meetings.push(...runners.flatMap((r) => fielders.flatMap((f) => meet(script, r, f))));

    const [runner, first] = ["runner_1", "1B"].map((who) =>
      script.actors.find(({ role }) => role === who),
    );
    if (event.kind !== "pitch" || !holdsRunner(event.before) || !runner || !first) return;
    const t = (script.thrownAt ?? 0) - 1.4;
    const at = sampleRoot(first, t).at;
    holding.push({
      where: label(script, "1B", t),
      toRunner: distance(at, sampleRoot(runner, t).at),
      toBag: distance(at, FIRST),
    });
    if (!script.hit) return;
    const contact = script.thrownAt!;
    let degrees = 0;
    for (let s = contact + 0.2; s < contact + 1.6; s += STEP) {
      const [from, to] = [s, s + STEP].map((when) => sampleRoot(first, when).yaw);
      degrees += (Math.atan2(Math.sin(to - from), Math.cos(to - from)) * 180) / Math.PI;
    }
    turns.push({ where: label(script, "1B", contact), degrees: Math.abs(degrees) });
  });

  beforeAll(async () => {
    // Infielders seldom take the ball to a bag themselves: on until there are enough of them.
    for (let seed = 1 + OTHER_GAMES; seed < 21 + OTHER_GAMES && steppingOff.length < 5; seed++)
      await showGame(seed);
  }, 300_000);

  it("no runner stands in the same place as a fielder", () => {
    expect(meetings.filter(({ seconds }) => seconds > 0.6)).toEqual([]);
  });

  it("runners hardly ever brush past anybody in the field", () => {
    // It was more than twenty times a game.
    expect(meetings.length / GAMES.length, JSON.stringify(meetings)).toBeLessThan(6);
  });

  it("a first baseman who holds a runner does so at the bag, not beside the lead", () => {
    expect(holding.length).toBeGreaterThan(20);
    expect(holding.filter(({ toRunner, toBag }) => toRunner < 1.5 || toBag > 1.2)).toEqual([]);
  });

  it("and goes from there to the play without spinning round", () => {
    expect(turns.length).toBeGreaterThan(8);
    expect(turns.filter(({ degrees }) => degrees > 230)).toEqual([]);
  });

  it("whoever takes the ball to a bag himself gets there before he steps off", () => {
    expect(steppingOff.length).toBeGreaterThan(3);
    expect(steppingOff.filter(({ metres }) => metres > 0.9)).toEqual([]);
  });

  /** Plays in which a runner and somebody in the field come close, with and without positions. */
  const CLOSE_PLAYS = ["26-56", "37-254", "over-heads-runner", "room-at-bags", "66-36"];
  const CLOSE_SAMPLES = ["doublePlay", "bunt", "triple", "fieldersChoice"] as const;
  /** Anybody at all, reaching or not, gets less time this near than the games above allow. */
  const TOUCHING = 0.45;
  const PASSING = 0.35;

  it("keeps runners and every fielder out of each other on saved close plays", async () => {
    const everyFielder = /^(P|C|1B|2B|3B|SS|LF|CF|RF)$/;
    const plays: [string, PlayEvent[]][] = CLOSE_SAMPLES.map((name) => [name, samplePair(name)]);
    for (const name of CLOSE_PLAYS) plays.push([name, await recordedPlay(name)]);
    const crowded: string[] = [];
    let looked = 0;
    for (const [name, events] of plays) {
      let stage: Stage | null = null;
      for (const event of events) {
        const script = buildPlayScript(event, {
          stage,
          pacing: "realistic",
          movement: currentMovement,
        });
        stage = stageAfter(script);
        const contact = script.cues.find((c) => c.kind === "sound" && c.sound.startsWith("bat_"));
        const live = event.kind === "steal" ? script.revealAt - 4 : contact?.t;
        if (live === undefined || script.revealAt <= live) continue;
        looked++;
        const runners = script.actors.filter(({ role }) => RUNNERS.test(role));
        const fielders = script.actors.filter(({ role }) => everyFielder.test(role));
        for (const runner of runners)
          for (const fielder of fielders) {
            let together = 0;
            for (let t = live; t < script.revealAt + 1; t += 0.1) {
              if (!isShown(runner, t) || !isShown(fielder, t)) continue;
              if (distance(sampleRoot(runner, t).at, sampleRoot(fielder, t).at) < TOUCHING)
                together += 0.1;
            }
            if (together > PASSING)
              crowded.push(
                `${name} ${label(script, runner.role, live)} in ${fielder.role} for ${together.toFixed(1)} s`,
              );
          }
      }
    }
    expect(looked).toBeGreaterThanOrEqual(plays.length);
    expect(crowded).toEqual([]);
  });
});

describe("nothing inside anything", () => {
  const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
  /** Every so many plays of a game are looked at, besides its home runs and its last play. */
  const EVERY = 25;

  /**
   * Naftali: "I just want to make sure we don't have the clipping and things that shouldn't happen in
   * the live 3d picture". Whole games as users see them, with everybody in the picture.
   */
  const touches: Touch[] = [];
  let parties = 0;
  /** Outfielders nearer to the fence than an arm at their side, and how many got close to it. */
  const againstFence: string[] = [];
  let atFence = 0;
  const whipsRound: string[] = [];
  const doublesBack: string[] = [];

  /** Metres in front of the fence, less than nothing behind it. */
  const toFence = ([x, z]: GroundPoint): number => {
    const angle = Math.atan2(x, -z);
    return Math.abs(angle) < Math.PI / 4 ? fenceDistance(angle) - Math.hypot(x, z) : Infinity;
  };

  const besideHand: string[] = [];
  const oneSpot: string[] = [];

  const watchFence = ({ actors, event, duration, ball }: PlayScript): void => {
    const out = actors.filter(({ role }) => /^[LCR]F$/.test(role));
    for (const track of out) {
      for (const [i, leg] of ball.entries()) {
        const before = ball[i - 1];
        if (leg.kind !== "flight" || before?.kind !== "held" || before.by !== track.role) continue;
        const off = Math.min(
          ...(["glove", "throwing"] as const).map((hand) =>
            Math.hypot(...handPoint(track, leg.t0, hand).map((v, n) => v - leg.from[n])),
          ),
        );
        if (off > 0.15) besideHand.push(`#${event.seq} ${track.role}: ${off.toFixed(2)} m`);
        const next = ball[i + 1];
        if (next?.kind !== "flight") continue;
        // And it doesn't make up for that in its first moments.
        const [begins, goesOn] = [leg, next].map(
          ({ from, to, t0, t1 }) => Math.hypot(to[0] - from[0], to[2] - from[2]) / (t1 - t0),
        );
        if (Math.abs(begins - goesOn) > 4 && leg.t1 - leg.t0 < 0.1)
          besideHand.push(
            `#${event.seq} ${track.role}: ${begins.toFixed(1)}, ${goesOn.toFixed(1)} m/s`,
          );
      }
      for (const mate of out) {
        if (mate.role <= track.role) continue;
        const [a, b] = [track, mate].map((one) => sampleRoot(one, duration - 0.1).at);
        const apart = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (apart < 0.8)
          oneSpot.push(`#${event.seq} ${track.role}+${mate.role}: ${apart.toFixed(2)} m`);
      }
    }
    for (const { role, path } of actors) {
      if (!/^[LCR]F$/.test(role)) continue;
      const near = path.filter(({ t }) => t < duration).map(({ at }) => toFence(at));
      const nearest = Math.min(...near);
      if (nearest < 3) atFence += 1;
      if (nearest < 0.6) againstFence.push(`#${event.seq} ${role}: ${nearest.toFixed(2)} m`);
    }
  };

  const watchTurns = ({ actors, event, duration, revealAt }: PlayScript): void => {
    for (const track of actors) {
      if (track.team === null || /^(bench|pen)_/.test(track.role)) continue;
      const until = Math.min(duration, track.visible[1]);
      let last = sampleRoot(track, Math.max(revealAt, track.visible[0])).yaw;
      let turned = -1;
      for (let t = Math.max(revealAt, track.visible[0]) + 1 / 30; t < until; t += 1 / 30) {
        const { yaw } = sampleRoot(track, t);
        const by = Math.abs(turnBy(0, yaw - last, 1)) * (180 / Math.PI);
        // Back the way he came within a moment, and both at a walk or faster. The pitcher does go
        // to his catcher and back.
        const [a, b, c] = [t - 0.3, t, t + 0.3].map((at) => sampleRoot(track, at).at);
        const [x, z, u, v] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
        const paces = Math.hypot(x, z) * Math.hypot(u, v);
        if (
          track.role.startsWith("mate_") &&
          t > turned + 1 &&
          t - 0.3 > revealAt &&
          paces > 0.09 &&
          x * u + z * v < -0.5 * paces
        ) {
          doublesBack.push(`#${event.seq} ${track.role} at ${t.toFixed(1)}`);
          turned = t;
        }
        if (by > 25)
          whipsRound.push(`#${event.seq} ${track.role} at ${t.toFixed(1)}: ${by.toFixed(0)}°`);
        last = yaw;
      }
    }
  };

  watchers.push((script, event, i) => {
    if (i === 0) return;
    const party =
      ("result" in event && event.result === "homerun") ||
      ("endsGame" in event && event.endsGame === true);
    // With the warm-ups of a new half inning in it, which move people about before the pitch.
    if ("outcome" in event && event.outcome === "in_play") watchFence(script);
    if (!party && i % EVERY !== 0) return;
    touches.push(...touchesIn(script, 1 / 10));
    if (!party) return;
    parties += 1;
    watchTurns(script);
  });

  const told = (some: Touch[]): string[] =>
    some.map(
      ({ seq, at, who, motions, deepest, seconds }) =>
        `#${seq} at ${at.toFixed(1)}: ${who}, ${motions}, ${(deepest * 100).toFixed(0)} cm for ${seconds.toFixed(1)} s`,
    );
  const sum = (some: Touch[]): number => some.reduce((all, { seconds }) => all + seconds, 0);

  it("nobody runs into the outfield fence, not even after a home run", () => {
    expect(parties).toBeGreaterThan(3);
    expect(told(touches.filter(({ kind }) => kind === "fence"))).toEqual([]);
  });

  it("outfielders stop in front of the fence when they go after a ball", () => {
    expect(atFence).toBeGreaterThan(3);
    expect(againstFence).toEqual([]);
  });

  it("the ball leaves an outfielder's hand near the fence, not the air beside him", () => {
    expect(besideHand).toEqual([]);
  });

  it("two outfielders after the same ball don't end up in each other", () => {
    expect(oneSpot).toEqual([]);
  });

  it("nobody walks to and fro in the handshakes after a win", () => {
    expect(doublesBack).toEqual([]);
  });

  it("nobody whips round while making room for the others", () => {
    expect(whipsRound).toEqual([]);
  });

  it("nobody's foot sinks into a base or into the ground", () => {
    const sunk = touches.filter(({ kind }) => kind === "base" || kind === "ground");
    expect(told(sunk.filter(({ motions }) => motions.endsWith("foot")))).toEqual([]);
  });

  it("neighbors on a bench don't sit with their arms in each other", () => {
    const sitting = touches.filter(({ motions }) => /^sit_\w+\+sit_/.test(motions));
    expect(told(sitting.filter(({ seconds, deepest }) => seconds > 1 && deepest > 0.05))).toEqual(
      [],
    );
  });

  it("teammates celebrate round each other, not through each other", () => {
    // Arms may brush; a body that goes through another one shows.
    const through = touches.filter(
      ({ kind, who, motions, deepest }) =>
        kind === "people" && /mate/.test(who) && /hips|trunk|thigh/.test(motions) && deepest > 0.05,
    );
    expect(sum(through), told(through).join("\n")).toBeLessThan(2);
  });
});
