import type { GloveMoment } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import {
  add,
  axisAngle,
  cross,
  dot,
  length,
  normalize,
  perpendicular,
  rotate,
  sub,
} from "@blipit/scene3d/motion/vec";
import { handPoint, handTurn, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "../timeline/buildScript";
import { pocketAt } from "../timeline/recordedBall";

/** Metres between where a ball is in the drawn glove and where the engine had it in its own. */
const CLOSE = 0.01;

/** `v` turned the shortest way that brings one direction to another. */
const turnedTo = (v: Vec3, from: Vec3, to: Vec3): Vec3 =>
  rotate(
    axisAngle(
      normalize(cross(from, to), perpendicular(from)),
      Math.acos(Math.min(1, dot(from, to))),
    ),
    v,
  );

interface Seen {
  event: PlayEvent;
  by: string;
  glove: readonly GloveMoment[];
}

const dropsIn = (event: PlayEvent): Seen[] =>
  event.kind === "pitch"
    ? (event.recorded?.steps ?? []).flatMap((step) =>
        step.type === "misplayed" && step.glove ? [{ event, by: step.by, glove: step.glove }] : [],
      )
    : [];

/** Seen in recordings: a dropped ball came out through the back of the leather. */
it("a ball that jumps out of a glove goes through the drawn one as the engine has it", async () => {
  const engine = await loadGameEngine();
  const drops: Seen[] = [];
  // About every other game has one. A change in the engine moves them to other games.
  for (const seed of [8, 10, 3, 13, 1, 5, 12]) {
    const game = startEngineGame(seed, {}, engine);
    const events = new Map<number, PlayEvent>();
    game.playOut(() =>
      (game.events() as PlayEvent[]).forEach((event) => events.set(event.seq, event)),
    );
    drops.push(...[...events.values()].flatMap(dropsIn));
    if (drops.length > 1) break;
  }
  expect(drops.length).toBeGreaterThan(1);
  const movement = currentMovement();
  for (const { event, by, glove } of drops) {
    const script = buildPlayScript(event, { stage: null, pacing: "realistic", movement });
    const track = script.actors.find(({ playerId }) => playerId === by)!;
    const after = glove.map(({ tick }) => (tick - glove[0].tick) / 50);
    // The stretch of its way that is cut at the same moments.
    const first = script.ball.findIndex((leg) =>
      after.slice(1).every((seconds, i) => {
        const on = script.ball[script.ball.indexOf(leg) + i];
        return on?.kind === "flight" && Math.abs(on.t1 - leg.t0 - seconds) < 1e-6;
      }),
    );
    expect(first, `${event.seq}`).toBeGreaterThan(0);
    const t = script.ball[first].t0;
    glove.forEach((moment, i) => {
      const when = t + after[i];
      const palm = rotate(handTurn(track, when, "glove"), [0, 1, 0]);
      const from = turnedTo(sub(moment.ball, pocketAt(moment)), moment.opens, palm);
      const [x, y, z] = add(handPoint(track, when, "glove"), from);
      // Out of a glove on the ground it can go no lower than that.
      const recorded: Vec3 = [x, Math.max(BALL_RADIUS, y), z];
      expect(
        length(sub(sampleBall(script, when)!, recorded)),
        `${event.seq}, ${after[i]} s`,
      ).toBeLessThan(CLOSE);
    });
    // And from there on without a jump.
    script.ball.slice(first).forEach((leg, i, legs) => {
      const next = legs[i + 1];
      if (leg.kind === "flight" && next?.kind === "flight" && next.t0 === leg.t1)
        expect(length(sub(next.from, leg.to))).toBeLessThan(BALL_RADIUS / 2);
    });
  }
}, 60_000);
