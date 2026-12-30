import { getMotionInfo } from "@blipit/scene3d/motion";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { gameBallShows, handPoint, sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { distance, filmGame, isShown, label, segmentAt } from "./games.testHelper";

let game: PlayScript[] = [];
beforeAll(() => {
  game = filmGame(42);
}, 600_000);

const FIELDERS = new Set(["P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"]);
const fieldersIn = ({ actors }: PlayScript): ActorTrack[] =>
  actors.filter(({ role }) => FIELDERS.has(role));

/** Hands that close on something else than a ball, or on nothing for a good reason. */
const CLOSES_FOR: ReadonlySet<MotionName> = new Set([
  "catcher_signs",
  "field_punch",
  "field_outs",
  "idle_cap",
  "pitch_rosin",
  "celebrate",
] satisfies MotionName[]);
/** A fist takes this long to open once its movement has given way to the next. */
const BLENDS = 0.4;
/** The curl of a hand that runs; a hand round a ball is at 0.7. */
const RELAXED = 0.56;
/** Hands this close together are one in the other: the hand is at the ball in the glove. */
const TOGETHER = 0.2;

/** Seconds in which a hand closes on its way down to a mask on the ground. */
const GOES_FOR = 0.45;
/** Whether that hand has his own mask in it, or is only just opening after it. */
const hasOwnGear = ({ headgear }: ActorTrack, t: number): boolean => {
  const { taken = Infinity, on, thrown } = headgear ?? {};
  return t > taken - GOES_FOR && t < (on ?? thrown?.t ?? Infinity) + BLENDS;
};

const throwingGrip = (track: ActorTrack, t: number): number => {
  const { pose } = sampleActor(track, t);
  return track.throws === "R" ? pose.gripR : pose.gripL;
};

/** Reported: the pitcher is holding a ball, but the ball is invisible. */
it("a hand closes on a ball only when the ball is in it", async () => {
  const empty: string[] = [];
  const loose: string[] = [];
  for (const script of game) {
    await takeTurn();
    const spares = script.spareBalls.flat();
    for (const track of fieldersIn(script)) {
      const has = (from: number, to: number) =>
        // A ball that is not drawn is not in anyone's hand.
        (gameBallShows(script, from) ? [...script.ball, ...spares] : spares).some(
          (s) =>
            s.kind === "held" &&
            s.by === track.role &&
            s.hand === "throwing" &&
            s.t0 <= to &&
            s.t1 >= from,
        );
      for (let t = 0; t < script.duration; t += 0.2) {
        if (!isShown(track, t)) continue;
        const grip = throwingGrip(track, t);
        const { motion } = segmentAt(track, t);
        if (has(t, t)) {
          if (grip < 0.65) loose.push(label(script, `${track.role} ${motion}`, t));
          continue;
        }
        if (grip <= RELAXED || has(t - 0.15, t + 0.15)) continue;
        if ([t, t - BLENDS].some((at) => CLOSES_FOR.has(segmentAt(track, at).motion))) continue;
        if (hasOwnGear(track, t)) continue;
        if (distance(handPoint(track, t, "glove"), handPoint(track, t, "throwing")) < TOGETHER)
          continue;
        empty.push(label(script, `${track.role} ${motion}`, t));
      }
    }
  }
  expect(empty.length, empty.join()).toBe(0);
  expect(loose.length, loose.join()).toBe(0);
}, 600_000);

/** Six times in this game the pitcher rubbed up a ball that somebody else was holding. */
it("the pitcher rubs up the ball itself, taken out of the glove and put back", () => {
  let rubs = 0;
  for (const script of game)
    for (const track of fieldersIn(script))
      for (const { motion, t0, offset } of track.segments) {
        if (motion !== "pitch_rub") continue;
        rubs++;
        const { touch = 0, release = 0 } = getMotionInfo(motion).markers;
        const [from, to] = [t0 - offset + touch, t0 - offset + release];
        const seen = gameBallShows(script, from) ? script.ball : script.spareBalls.flat();
        const out = seen.find((s) => s.kind === "held" && Math.abs(s.t0 - from) < 1e-6);
        expect(out, label(script, "rub", t0)).toMatchObject({ by: "P", hand: "throwing", t1: to });
        // It changes hands where they meet, not through the air.
        for (const t of [from, to])
          expect(
            distance(handPoint(track, t, "glove"), handPoint(track, t, "throwing")),
            label(script, "hands", t),
          ).toBeLessThan(0.15);
      }
  expect(rubs).toBeGreaterThan(20);
});

const gloveGrip = (track: ActorTrack, t: number): number => {
  const { pose } = sampleActor(track, t);
  return track.throws === "R" ? pose.gripL : pose.gripR;
};
/** Seconds after the touch by which it has had time to shut. */
const SHUT_BY = 0.05;
/** Seconds that a glove takes to give way to the hand inside it, at most. */
const GIVES_WAY = 0.15;
const between = (track: ActorTrack, t: number) =>
  distance(handPoint(track, t, "glove"), handPoint(track, t, "throwing"));

/** Reported: "the glove should close much more". It stayed open around every ball. */
it("a glove shuts around the ball and stays shut until the ball is taken out", async () => {
  const open: string[] = [];
  const early: string[] = [];
  /** Shut although the bare hand is inside, or has just come for the ball. */
  const inTheWay: string[] = [];
  let [caught, taken, waits] = [0, 0, 0];
  for (const script of game) {
    await takeTurn();
    for (const ball of [script.ball, ...script.spareBalls])
      for (const [i, s] of ball.entries()) {
        if (s.kind !== "held" || s.hand !== "glove") continue;
        const track = script.actors.find(({ role }) => role === s.by);
        const until = Math.min(s.t1, script.duration);
        if (!track || until - s.t0 < 0.3) continue;
        // Nor is a ball that is not drawn in anyone's glove.
        if (ball === script.ball && !gameBallShows(script, s.t0)) continue;
        const flew = ball[i - 1]?.kind === "flight";
        if (flew) caught++;
        const name = `${s.by} ${segmentAt(track, s.t0).motion}`;
        if (flew && s.t0 > 0.1 && gloveGrip(track, s.t0 - 0.02) > 0.75)
          early.push(label(script, name, s.t0));
        const next = ball[i + 1];
        if (next?.kind === "held" && next.hand === "throwing" && next.t0 < script.duration) {
          taken++;
          if (gloveGrip(track, next.t0) > 0.75) inTheWay.push(label(script, name, next.t0));
        }
        for (let t = s.t0 + SHUT_BY; t < until - 0.11; t += 0.1) {
          const pitches = [t - GIVES_WAY, t, t + GIVES_WAY].map((at) =>
            segmentAt(track, at).motion.startsWith("pitch_"),
          );
          if (pitches[1] || pitches[2]) {
            // The pitcher's hand waits in his glove, round the ball.
            const near = [t - GIVES_WAY, t, t + GIVES_WAY].map((at) => between(track, at));
            if (pitches.every(Boolean) && Math.max(...near) < 0.14 && t - GIVES_WAY > s.t0) {
              waits++;
              if (gloveGrip(track, t) > 0.75) inTheWay.push(label(script, `${name} in`, t));
            }
            if (Math.min(...near) < 0.35) continue;
          }
          if (gloveGrip(track, t) < 0.98 || gloveGrip(track, t) > 1)
            open.push(label(script, name, t));
        }
      }
  }
  expect(caught).toBeGreaterThan(200);
  expect(open.length, open.slice(0, 9).join()).toBe(0);
  expect(early.length, early.slice(0, 9).join()).toBe(0);
  expect(taken).toBeGreaterThan(100);
  expect(waits).toBeGreaterThan(100);
  expect(inTheWay.length, inTheWay.slice(0, 9).join()).toBe(0);
}, 600_000);

/** Grounders and flies that got away left the glove open, as if the ball had missed it. */
it("a glove starts to shut around a ball that jumps out of it, and opens again", async () => {
  const engine = await loadGameEngine();
  let dropped = 0;
  for (const seed of [1, 2, 3, 20, 22]) {
    await takeTurn();
    const game = startEngineGame(seed, {}, engine);
    const events = new Map<number, PlayEvent>();
    game.playOut(() => game.events().forEach((event) => events.set(event.seq, event)));
    for (const event of events.values()) {
      if (event.kind !== "pitch") continue;
      const steps = event.recorded?.steps ?? [];
      const up = steps.find((s) => s.type === "fielded" || s.type === "misplayed");
      if (up?.type !== "misplayed" || up.how !== "drop" || up.untouched || up.skid) continue;
      const script = buildPlayScript(event, {
        stage: null,
        pacing: "realistic",
        movement: currentMovement(),
      });
      const track = script.actors.find(({ playerId }) => playerId === up.by)!;
      const touches = script.cues.filter((c) => c.kind === "sound" && c.sound === "glove_catch");
      const [from, to] = track.ballInGlove?.find(([t]) => touches.some((c) => c.t === t)) ?? [0, 0];
      const name = label(script, `${seed} ${track.role}`, from);
      expect(to - from, name).toBeCloseTo(0.02);
      const waiting = gloveGrip({ ...track, ballInGlove: [] }, to);
      const share = (gloveGrip(track, to) - waiting) / (1 - waiting);
      expect(share, name).toBeGreaterThan(0.2);
      expect(share, name).toBeLessThan(0.7);
      dropped++;
    }
  }
  expect(dropped).toBeGreaterThan(2);
}, 600_000);
