import "fake-indexeddb/auto";

import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { batSweetSpot } from "@blipit/scene3d/motion";
import {
  sampleActor,
  sampleBall,
  sampleRoot,
  sampleSpareBall,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import { sideOf } from "./battingView";
import { followOn } from "./followOn";
import { type LivePitch, showPitch } from "./livePitch";
import { stateFor } from "./matchup";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const FRAME = 1 / 60;
/** Seconds after the plate at which the next pitch begins by itself, LINGERS.missed in battingRound.ts. */
const OVER = 0.5;

let game: PracticeGame;
/** Pitches that got the hitter, after which the ball lay at his feet. */
let atHisFeet: LivePitch[];
/** Those after which it bounced off him, far out in front. */
let farOff: LivePitch[];

const thrown = (number: number, target: { x: number; y: number }) =>
  game
    .pitch(number, { kind: game.kinds[number % game.kinds.length]!, target })
    .answer({ swing: false });
const batterOf = ({ script }: LivePitch) => script.actors.find(({ role }) => role === "batter")!;
const doing = (pitch: LivePitch, motion: string) =>
  batterOf(pitch).segments.find((segment) => segment.motion === motion);
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const goesOn = (last: LivePitch, number = 60) =>
  followOn(showPitch(thrown(number, { x: 0, y: 0 })), {
    script: last.script,
    time: last.plate + OVER,
  });

const gameOf = async (bats: "L" | "R") => {
  const roster = rosterOf("aa");
  const lineup = roster.lineup.map((one) => ({ ...one, handedness: bats }));
  const team = makeTeam({ id: "aa", roster: { ...roster, lineup } });
  const view = stateFor({
    team,
    batterId: lineup[0]!.id,
    pitcherId: roster.pitchers[0]!.id,
  });
  // New for every practice, and it decides how somebody takes the blow.
  return practiceGame({ ...view, gameInstanceId: "hit-him" }, 3, await loadGamePhysics());
};

describe.each(["R", "L"] as const)("a pitch that hit a hitter from the %s side", (bats) => {
  beforeAll(async () => {
    game = await gameOf(bats);
    const inside = [-1, 1].flatMap((side) =>
      Array.from({ length: 24 }, (_, i) =>
        thrown(i + 1, { x: side * 2.6, y: ((i % 5) - 2) * 0.6 }),
      ),
    );
    const got = inside
      .filter(({ recorded }) => recorded?.call === "hitBatter")
      .map((event) => showPitch(event));
    atHisFeet = got.filter((pitch) => doing(pitch, "bat_nudge"));
    farOff = got.filter((pitch) => !doing(pitch, "bat_nudge"));
  });

  it("leaves the ball at his feet or far out in front", () => {
    expect(sideOf(batterOf(atHisFeet[0]!))).toBe(bats);
    expect(atHisFeet.length).toBeGreaterThan(4);
    expect(farOff.length).toBeGreaterThan(4);
    for (const { script } of farOff) expect(sampleBall(script, 1000)![2]).toBeLessThan(-2);
  });

  it("doesn't move the ball before the bat touches it", () => {
    for (const pitch of atHisFeet) {
      const { script } = pitch;
      const track = batterOf(pitch);
      const nudge = doing(pitch, "bat_nudge")!;
      const lay = sampleBall(script, nudge.t0)!;
      const knocked = script.ball.find(({ kind, t0 }) => kind === "flight" && t0 > nudge.t0)!;
      const barrel = (t: number) => {
        const { root, scale, pose } = sampleActor(track, t);
        const sweet = batSweetSpot(pose, track.segments[0]!.params.side)!;
        return Array.from(
          { length: 41 },
          (_, i) =>
          toWorld(root, scale, sweet.map((v, n) => v + pose.batDir![n]! * (i / 40) * 0.137) as unknown as Vec3), // prettier-ignore
        );
      };
      const gap = (t: number) =>
        Math.min(...barrel(t).map((at) => apart(at, sampleBall(script, t)!)));
      expect(apart(sampleBall(script, knocked.t0)!, lay)).toBeLessThan(0.001);
      // The middle of the barrel is 7 cm from the middle of the ball as they touch.
      expect(gap(knocked.t0)).toBeLessThan(0.075);
      expect(gap(knocked.t0 - 0.05)).toBeGreaterThan(0.1);
      for (let t = nudge.t0; t < nudge.t1; t += FRAME) {
        expect(gap(t), `in the ball at ${(t - knocked.t0).toFixed(2)}`).toBeGreaterThan(0.06);
        for (const [x, y, z] of barrel(t))
          expect(y - groundHeight(x, z), `in the ground at ${(t - nudge.t0).toFixed(2)}`).toBeGreaterThan(0.01); // prettier-ignore
      }
    }
  });

  it("ends with the ball out of the way and still there, and him back in the box", () => {
    for (const last of [...atHisFeet, ...farOff]) {
      const { pitch, begins, takes } = goesOn(last);
      const { script, release } = pitch;
      const nth = script.spareBalls.length - 1;
      const [x, , z] = sampleSpareBall(script, nth, release)!;
      expect(z, `rolled to ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(-2.9);
      // It never jumps from one picture to the next, not even where the next pitch takes over.
      let was = sampleBall(last.script, last.plate + OVER)!;
      for (let t = begins; t < release; t += FRAME) {
        const at = t < takes ? sampleBall(script, t)! : sampleSpareBall(script, nth, t)!;
        expect(apart(at, was) / FRAME, `at ${(t - begins).toFixed(2)}`).toBeLessThan(20);
        was = at;
      }
      const before = sampleRoot(batterOf(last), last.release).at;
      const again = sampleRoot(batterOf(pitch), release - 1).at;
      expect(Math.hypot(before[0] - again[0], before[1] - again[1])).toBeLessThan(0.02);
    }
  });

  it("has the pitcher wait until he is ready", () => {
    for (const last of [...atHisFeet, ...farOff]) {
      const { pitch } = goesOn(last);
      const { segments } = batterOf(pitch);
      const back = segments.find(({ motion }) => ["bat_nudge", "bat_step_in"].includes(motion))!;
      expect(back.t1).toBeLessThan(pitch.release - 1.1);
    }
  });
});
