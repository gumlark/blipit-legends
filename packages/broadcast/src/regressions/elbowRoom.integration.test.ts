import { BASES, FIRST } from "@blipit/scene3d/field/geometry";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { recordedPlay } from "@test/helpers/recordedGame";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { samplePair } from "../timeline/samples.testHelper";
import type { Stage } from "../timeline/stage";
import { holdsRunner, stageAfter } from "../timeline/stage";
import { distance, isShown, label, segmentAt } from "./games.testHelper";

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

beforeAll(async () => {
  for (const seed of GAMES) {
    await showGame(seed, (script, event) => {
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
  }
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
