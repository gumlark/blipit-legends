import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import { type Stage, stageAfter } from "../timeline/stage";
import { segmentAt } from "./games.testHelper";

const DEGREES = 180 / Math.PI;
/** Seconds before the ball is in the glove at which he has to have it in front of him. */
const SEES = 0.3;
/** Degrees to either side that a player sees well with a turn of the head. */
const IN_FRONT = 60;
/** The most that hips turn in a sixtieth of a second, from before the catch to the throw, degrees. */
const SPIN = 15;
const OUTFIELD = ["LF", "CF", "RF"];

const between = (a: number, b: number): number =>
  Math.abs((((((a - b) * DEGREES + 540) % 360) + 360) % 360) - 180);

const awayFrom = (track: ActorTrack, t: number, ball: Vec3): number => {
  const { at, yaw } = sampleActor(track, t).root;
  return between(Math.atan2(ball[0] - at[0], ball[2] - at[1]), yaw);
};

/** Reported for two doubles off the wall: taken with the back to the ball. */
it("outfielders face the ball that comes back to them off the wall", async () => {
  const game = startEngineGame(42, {}, await loadGameEngine());
  const events = new Map<number, PlayEvent>();
  game.playOut(() =>
    (game.events() as PlayEvent[]).forEach((event) => events.set(event.seq, event)),
  );
  const movement = currentMovement();
  const wrong: string[] = [];
  let [taken, turned] = [0, 0];
  let stage: Stage | null = null;
  for (const event of events.values()) {
    await takeTurn();
    const script = buildPlayScript(event, { stage, pacing: "realistic", movement });
    stage = stageAfter(script);
    script.ball.forEach((part, i) => {
      const last = script.ball[i - 1];
      if (part.kind !== "held" || part.hand !== "glove" || last?.kind !== "flight") return;
      const track = script.actors.find(({ role }) => role === part.by);
      if (!track || !OUTFIELD.includes(part.by) || last.t1 > script.duration) return;
      // A fly on the run comes in over the shoulder, with the head turned back to it.
      if (segmentAt(track, last.t1).motion === "field_catch_run") return;
      const seen = last.t1 - SEES;
      const flight = script.ball.find(
        (leg): leg is Extract<BallSegment, { kind: "flight" }> =>
          leg.kind === "flight" && leg.t0 <= seen && leg.t1 >= seen,
      );
      if (!flight) return;
      taken += 1;
      const off = awayFrom(track, seen, flightPosition(flight, seen));
      const { at, yaw } = sampleActor(track, last.t1).root;
      const where = `#${event.seq} ${part.by}`;
      if (off > IN_FRONT) wrong.push(`${where} ${off.toFixed(0)} degrees from the ball`);
      if (between(yaw, Math.atan2(-at[0], -at[1])) <= IN_FRONT) return;
      turned += 1;
      const yaws = Array.from({ length: 121 }, (_, n) => {
        const { root, pose } = sampleActor(track, last.t1 - 0.5 + n / 60);
        return root.yaw + pose.pelvisRot[0];
      });
      const spin = Math.max(...yaws.slice(1).map((now, n) => between(now, yaws[n])));
      if (spin > SPIN)
        wrong.push(`${where} turns his hips ${spin.toFixed(0)} degrees in a picture`);
    });
  }
  expect(taken).toBeGreaterThan(20);
  // The doubles off the wall are among them.
  expect(turned).toBeGreaterThan(1);
  expect(wrong).toEqual([]);
}, 60_000);
