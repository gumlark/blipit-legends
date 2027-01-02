import { BASES, FIRST } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { sampleActor, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, describe, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";
import { recordedPlay } from "@test/helpers/recordedGame";

import revision34 from "../../../../src/test/plays/own-bag-34.json";
import earlierOuts from "../../../../src/test/plays/own-bag-before-34.json";
import ownBag from "../../../../src/test/plays/saved/outs-at-his-own-bag.json";
import { buildPlayScript } from "../timeline/buildScript";
import { filmSaved } from "../timeline/filmSaved.testHelper";
import type { PlayScript } from "../timeline/playScript";
import { samplePair } from "../timeline/samples.testHelper";
import type { Stage } from "../timeline/stage";
import { holdsRunner, stageAfter } from "../timeline/stage";
import {
  degreesBetween,
  distance,
  isShown,
  jointsOf,
  type Kinds,
  label,
  pairsOf,
  segmentAt,
} from "./games.testHelper";

/** Set to look at other games than usual, as in the other broadcast tests. */
const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
const STEP = 1 / 30;
const THROWS = /^(?:field_throw|field_toss|catcher_throw|warmup_throw)$/;
const INFIELD = new Set(["P", "1B", "2B", "3B", "SS"]);

const throws: { where: string; motion: string; crouched: boolean; low: number; rise: number }[] =
  [];
/** The catcher's throws back to the pitcher. */
const lobs: { who: string; motion: string; runners: boolean; hips: number }[] = [];
interface Measurements {
  unassisted: { where: string; toBag: number; offBag: number; fastest: number }[];
  steppingOff: { where: string; metres: number }[];
}
const empty = (): Measurements => ({ unassisted: [], steppingOff: [] });
const shared = empty();
// Keep the two six-play samples separate so neither can mask a change to the median.
const samples = [
  { name: "current", plays: ownBag, measured: empty() },
  { name: "revision 34", plays: revision34, measured: empty() },
];
// Neighbouring pairs can contain the same play. Different games can reuse a sequence number.
const measuredTurns = new WeakSet<PlayEvent>();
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
    if (measuredTurns.has(script.event)) return;
    measuredTurns.add(script.event);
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
const measureUnassisted = (
  script: PlayScript,
  track: ActorTrack,
  { unassisted }: Measurements,
): void => {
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

/** Metres from the bag at which whoever took the ball there himself steps off again. */
const measureSteppingOff = (script: PlayScript, { steppingOff }: Measurements): void =>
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

/** Both looks at whoever takes the ball to a bag himself. */
const measureKept = (script: PlayScript, measured = shared): void => {
  measureSteppingOff(script, measured);
  script.actors.forEach((track) => measureUnassisted(script, track, measured));
};

/** With the ball and body physics of the game people play. */
const draw = (event: PlayEvent, stage: Stage | null): PlayScript =>
  buildPlayScript(event, { stage, pacing: "realistic", movement: currentMovement });

/** Checks of other kinds that look at the same plays. */
const watchers: ((script: PlayScript, event: PlayEvent) => void)[] = [];

/** A play, and the one before it, which is as good to look at. */
const watchPair = ([earlier, event]: readonly PlayEvent[]): void => {
  const before = draw(earlier, null);
  const stage = stageAfter(before);
  const script = draw(event, stage);
  measureSeam(script, before);
  measureApart(script, event, stage);
  for (const one of [before, script]) {
    for (const watch of watchers) watch(one, one.event);
    one.actors.forEach((track) => {
      measureThrows(one, track);
      measureLobs(one, track);
      measureTurns(one, track);
    });
    measureKept(one);
  }
};

const isThrownToFirst = (event: PlayEvent): boolean =>
  event.kind === "pitch" &&
  event.result === "ground_out" &&
  !!event.recorded?.steps.some((step) => step.type === "threw" && step.to === 1);
const isInPlay = (event: PlayEvent): boolean =>
  event.kind === "pitch" && event.outcome === "in_play";
const isHit = (event: PlayEvent): boolean =>
  event.kind === "pitch" && /^(single|double|triple)$/.test(event.result ?? "");
const KINDS: Kinds = [
  [4, ({ kind }) => kind === "steal"],
  [6, isThrownToFirst],
  [5, (event) => isInPlay(event) && holdsRunner(event.before)],
  [4, (event) => isHit(event) && event.before.baseLayout.some(Boolean)],
  // With nobody on, a catcher may stay down for his lob to the mound.
  [5, (event) => event.kind === "pitch" && !event.before.baseLayout.some(Boolean)],
];

// A step at a time, because the limit on a step also has to hold on slow machines.
const PARTS = 5;
for (const seed of [6, 37]) {
  let pairs: ReturnType<typeof pairsOf> = [];
  beforeAll(async () => {
    await loadGameEngine();
    pairs = pairsOf(await playEngineGame(seed + OTHER_GAMES), KINDS);
  });
  for (let part = 0; part < PARTS; part++)
    beforeAll(() => pairs.filter((_, i) => i % PARTS === part).forEach(watchPair));
}
beforeAll(async () => {
  for (const script of filmSaved(earlierOuts)) measureKept(script);
  for (const { plays, measured } of samples) {
    const films = filmSaved(plays);
    expect(films).toHaveLength(6);
    for (const script of films) measureKept(script, measured);
  }
  // A throw from second and a throw across the diamond, independent of who covers in a new game.
  for (const name of ["1-59", "10-177"]) {
    const event = (await recordedPlay(name)).find(isThrownToFirst);
    if (!event) throw Error(`Missing throw to first in ${name}`);
    const script = draw(event, null);
    script.actors.forEach((track) => measureTurns(script, track));
  }
});

it("has everybody on their feet for a throw, but for the catcher's lob to the mound", () => {
  expect(throws.filter(({ motion }) => motion === "field_toss").length).toBeGreaterThan(20);
  expect(throws.filter(({ motion }) => motion === "catcher_throw").length).toBeGreaterThan(6);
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
  expect(seams.length).toBeGreaterThan(35);
  expect(seams.filter(({ jump }) => jump > 0.1)).toEqual([]);
});

it("has the catcher get up no faster than legs can push", () => {
  const fromCrouch = throws.filter(({ crouched }) => crouched);
  expect(fromCrouch.length).toBeGreaterThan(35);
  // Popping up for a throw to a bag is quicker than getting up to toss the ball back.
  const most = (motion: string): number => (motion === "catcher_throw" ? 2 : 1.2);
  expect(fromCrouch.filter(({ motion, rise }) => rise > most(motion))).toEqual([]);
});

it.each(samples)(
  "keeps the legs of an infielder who takes it to the bag himself from crossing ($name)",
  ({ measured }) => {
    const unassisted = [...shared.unassisted, ...measured.unassisted];
    expect(unassisted.length).toBeGreaterThan(2);
    const crossed = unassisted.map(({ toBag }) => toBag).sort((a, b) => a - b);
    // Round a bend one foot comes down just past the other.
    expect(crossed[Math.floor(crossed.length / 2)]).toBeLessThan(0.35);
    // With the bag behind him he sets off with one long step across; stepping off the bag does not.
    expect(unassisted.filter(({ toBag }) => toBag > 0.8)).toEqual([]);
    expect(unassisted.filter(({ offBag }) => offBag > 0.1)).toEqual([]);
    expect(unassisted.filter(({ fastest }) => fastest > 750)).toEqual([]);
  },
);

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

  watchers.push((script, event) => {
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

  it("no runner stands in the same place as a fielder", () => {
    expect(meetings.filter(({ seconds }) => seconds > 0.6)).toEqual([]);
  });

  it("runners hardly ever brush past anybody in the field", () => {
    // Once in these plays. Before it was mended, more than twenty times a game.
    expect(meetings.length, JSON.stringify(meetings)).toBeLessThan(4);
  });

  it("a first baseman who holds a runner does so at the bag, not beside the lead", () => {
    expect(holding.length).toBeGreaterThan(20);
    expect(holding.filter(({ toRunner, toBag }) => toRunner < 1.5 || toBag > 1.2)).toEqual([]);
  });

  it("and goes from there to the play without spinning round", () => {
    expect(turns.length).toBeGreaterThan(8);
    expect(turns.filter(({ degrees }) => degrees > 230)).toEqual([]);
  });

  it.each(samples)(
    "whoever takes the ball to a bag himself gets there before he steps off ($name)",
    ({ measured }) => {
      const steppingOff = [...shared.steppingOff, ...measured.steppingOff];
      expect(steppingOff.length).toBeGreaterThan(3);
      expect(steppingOff.filter(({ metres }) => metres > 0.9)).toEqual([]);
    },
  );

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
