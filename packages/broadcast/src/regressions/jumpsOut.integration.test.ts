import type { GloveMoment } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { dot, length, rotate, scale, sub } from "@blipit/scene3d/motion/vec";
import { handPoint, handTurn, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "../timeline/buildScript";
import { pocketAt } from "../timeline/recordedBall";

/** Metres between the drawn pocket and the engine's: it speeds up and slows down between two of its places. */
const CLOSE = 0.03;
/** The same for the ball, whose way starts where it meets the drawn leather. */
const ASIDE = 0.06;
/** Cosine of 30 degrees between where the two gloves are open to. */
const TURNED = 0.86;
/** Metres a second by which a ball may change its way in the air as it leaves the glove. */
const TURNS = 1.5;
/** Seconds between two looks at the ball. */
const STEP = 0.004;

interface Seen {
  event: PlayEvent;
  by: string;
  glove: readonly GloveMoment[];
}

/** Not from fouls: the picture has those come down without the glove. */
const dropsIn = (event: PlayEvent): Seen[] =>
  event.kind === "pitch" && event.outcome !== "foul"
    ? (event.recorded?.steps ?? []).flatMap((step) =>
        step.type === "misplayed" && step.glove ? [{ event, by: step.by, glove: step.glove }] : [],
      )
    : [];

// About one game in three has one. A change in the engine moves them to other games.
const SEEDS = [8, 14, 7, 11, 15, 16, 2, 17, 1];
const drops: Seen[] = [];

/** The next dropped ball, from as many games as that takes. */
const nextDrop = async (): Promise<Seen> => {
  const engine = await loadGameEngine();
  while (drops.length === 0) {
    const seed = SEEDS.shift();
    if (seed === undefined) throw new Error("These games have too few dropped balls: add others");
    const game = startEngineGame(seed, {}, engine);
    // The game itself keeps only its latest plays.
    const events = new Map<number, PlayEvent>();
    game.playOut(() =>
      (game.events() as PlayEvent[]).forEach((event) => events.set(event.seq, event)),
    );
    drops.push(...[...events.values()].flatMap(dropsIn));
  }
  return drops.shift()!;
};

/** Seen in recordings: a dropped ball came out through the back of the leather. */
it.each(["first", "second", "third", "fourth"])(
  "a ball that jumps out of a glove goes through the drawn one as the engine has it, the %s",
  async () => {
    const { event, by, glove } = await nextDrop();
    const movement = currentMovement();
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
    const name = (when: number) => `${event.seq}, ${(when - t).toFixed(3)} s`;
    glove.forEach((moment, i) => {
      const when = t + after[i];
      // The glove is where the engine has it, open the same way, and so is the ball.
      const pocket = handPoint(track, when, "glove");
      expect(length(sub(pocket, pocketAt(moment))), name(when)).toBeLessThan(CLOSE);
      const palm = rotate(handTurn(track, when, "glove"), [0, 1, 0]);
      expect(dot(palm, moment.opens), name(when)).toBeGreaterThan(TURNED);
      const [x, y, z] = moment.ball;
      const recorded: Vec3 = [x, Math.max(BALL_RADIUS, y), z];
      expect(length(sub(sampleBall(script, when)!, recorded)), name(when)).toBeLessThan(ASIDE);
    });
    // It leaves as fast and in the direction that the engine has, with nothing there to turn it.
    const until = t + after[after.length - 1];
    const speed = (from: number, to: number) =>
      scale(sub(sampleBall(script, to)!, sampleBall(script, from)!), 1 / (to - from));
    // Unless it is at the ground by then.
    if (sampleBall(script, until + 0.03)![1] > 2 * BALL_RADIUS)
      expect(
        length(sub(speed(until, until + 0.01), speed(until - 0.01, until))),
        `${event.seq}`,
      ).toBeLessThan(TURNS);
    // One flight after the other, before the glove too, and nowhere a jump.
    const air = script.ball.filter(({ t1, t0 }) => t1 > t - 0.7 && t0 < until + 0.7);
    air.slice(1).forEach((leg, i) => expect(leg.t0, name(leg.t0)).toBeCloseTo(air[i].t1, 6));
    const from = Math.max(air[0].t0, t - 0.6);
    const fastest = length(speed(t - 0.02, t - 0.01)) * 1.5;
    for (let when = from; when < t - STEP; when += STEP)
      expect(length(speed(when, when + STEP)), name(when)).toBeLessThan(fastest);
    script.ball.slice(first).forEach((leg, i, legs) => {
      const next = legs[i + 1];
      if (leg.kind === "flight" && next?.kind === "flight" && next.t0 === leg.t1)
        expect(length(sub(next.from, leg.to))).toBeLessThan(BALL_RADIUS / 2);
    });
  },
  60_000,
);
