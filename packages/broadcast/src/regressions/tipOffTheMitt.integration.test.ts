import type { BatPhysics, Launch, PitchFlight } from "@blipit/engine";
import { offTheMitt } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { length, sub } from "@blipit/scene3d/motion/vec";
import { handPoint, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { currentMovement, loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, describe, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { buildPlayScript } from "../timeline/buildScript";
import { pocketAt } from "../timeline/recordedBall";

/** Metres between the drawn pocket and the engine's. */
const CLOSE = 0.03;
/** Metres that nobody sees. */
const TINY = 0.005;
/** The points of a path are those under the ball. One off the bat is drawn where its middle is. */
const raised = ([x, y, z]: Vec3): Vec3 => [x, y + BALL_RADIUS, z];

/** A pitch at the knees, and the ways a bat that only gets a piece of it can send it on. */
const flight: PitchFlight = {
  kind: "fastball",
  speed: 41,
  arrives: 0.42,
  spot: { x: 0, y: 0 },
  seen: { x: 0, y: 0 },
  position: [0.02, 0.8, -0.5],
  velocity: [0.4, -3, 38],
  spin: [-200, 30, 0],
};
const tipped = (angle: number, spray: number): Launch => ({
  speed: 34,
  angle,
  spray,
  origin: [0.02, 0.8, -0.5],
  spin: [-150, 20, 0],
  after: 0,
});

describe("a foul tip that the catcher can't hold", () => {
  let physics: BatPhysics;
  let foul: PitchEvent;
  beforeAll(async () => {
    physics = await loadGamePhysics();
    foul = (await playEngineGame(5)).find(
      (event): event is PitchEvent =>
        event.kind === "pitch" && event.outcome === "foul" && event.recorded?.launch != null,
    )!;
  }, 60_000);

  const WAYS = [-7, -4, 0].flatMap((angle) => [176, 178, -176].map((spray) => [angle, spray]));

  it.each(WAYS)(
    "goes off the mitt and not through him, %i degrees up toward %i",
    (angle, spray) => {
      const { path, glove } = offTheMitt(tipped(angle, spray), flight, { physics })!;
      const { points, strikes, lands } = path;
      expect(strikes![0]).toMatchObject({ id: "catcher:mitt", tick: glove![0].tick });
      // The leather takes the pace off it, whichever way it sends it.
      const free = glove!.at(-1)!;
      const [, ...from] = points.find(([tick]) => tick === free.tick)!;
      const [later, ...to] = points.find(([tick]) => tick > free.tick + 0.2)!;
      const speed = (Math.hypot(...to.map((v, n) => v - from[n])) * 50) / (later - free.tick);
      expect(speed).toBeLessThan(tipped(angle, spray).speed * 0.75);
      // In the end it lies on the ground.
      expect(points[points.length - 1][2]).toBeLessThan(0.1);
      expect(lands).toBeGreaterThan(free.tick);
      // All of one piece, the glove's part included.
      for (const [i, [tick, ...at]] of points.entries()) {
        if (i === 0) continue;
        const [before, ...from] = points[i - 1];
        expect(tick).toBeGreaterThan(before);
        const metres = Math.hypot(...at.map((v, n) => v - from[n]));
        expect(metres).toBeLessThan(((tick - before) / 50) * 45 + 0.01);
      }
      for (const { tick, ball } of glove!) expect(points).toContainEqual([tick, ...ball]);
    },
  );

  it("goes on when he doesn't get to it", () => {
    expect(offTheMitt(tipped(14, 180), flight, { physics })).toBeNull();
    expect(offTheMitt(tipped(0, 160), flight, { physics })).toBeNull();
  });

  it("is shown with the mitt right there, and the ball never out of the picture", () => {
    const launch = tipped(-4, 178);
    const popped = offTheMitt(launch, flight, { physics })!;
    const recorded = { ...foul.recorded!, launch, ...popped };
    const script = buildPlayScript(
      { ...foul, recorded },
      { stage: null, pacing: "realistic", movement: currentMovement },
    );
    const catcher = script.actors.find(({ role }) => role === "C")!;
    const legs = script.ball.filter((leg) => leg.kind === "flight");
    const bat = script.cues.find((cue) => cue.kind === "sound" && cue.sound === "bat_foul")!.t;
    const meets = bat + popped.glove![0].tick / 50;
    for (const moment of popped.glove!) {
      const when = bat + moment.tick / 50;
      const apart = length(sub(handPoint(catcher, when, "glove"), raised(pocketAt(moment))));
      expect(apart, `${moment.tick}`).toBeLessThan(CLOSE);
      expect(length(sub(sampleBall(script, when)!, raised(moment.ball)))).toBeLessThan(TINY);
    }
    // From the bat until it lies still there is no jump.
    const after = legs.filter(({ t0 }) => t0 >= bat - 1e-6);
    for (const [i, leg] of after.entries()) {
      if (i === 0 || leg.t0 > after[i - 1].t1 + 1e-6) continue;
      expect(Math.hypot(...leg.from.map((v, n) => v - after[i - 1].to[n]))).toBeLessThan(TINY);
    }
    expect(script.cues).toContainEqual(expect.objectContaining({ sound: "glove_catch", t: meets }));
  });
});
