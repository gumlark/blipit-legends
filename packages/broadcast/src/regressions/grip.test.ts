import { getMotionInfo } from "@blipit/scene3d/motion";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { gameBallShows, handPoint, sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { beforeAll, expect, it } from "vitest";

import { takeTurn } from "@test/helpers/takeTurn";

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

/** Reported: "the glove should close much more". It stayed open around every ball. */
it("a glove shuts around the ball and stays shut until the ball is taken out", async () => {
  const open: string[] = [];
  const early: string[] = [];
  let caught = 0;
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
        for (let t = s.t0 + SHUT_BY; t < until - 0.11; t += 0.1)
          if (gloveGrip(track, t) < 0.98 || gloveGrip(track, t) > 1)
            open.push(label(script, name, t));
      }
  }
  expect(caught).toBeGreaterThan(200);
  expect(open.length, open.slice(0, 9).join()).toBe(0);
  expect(early.length, early.slice(0, 9).join()).toBe(0);
}, 600_000);
