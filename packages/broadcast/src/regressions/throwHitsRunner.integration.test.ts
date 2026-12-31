import { advance, ballAt, type Game, type GameEvent, thrownPath } from "@blipit/engine";
import { BAG_AT } from "@blipit/engine/testing";
import { distance } from "@blipit/scene3d/field/geometry";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement, loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { tellPlay } from "@feat/gameplay/engineAdapter/simulation";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "../timeline/buildScript";
import { roleOf } from "../timeline/inPlay";

const FRAME = 1 / 60;
/** Meters the ball may go from one picture to the next: faster than any throw. */
const FARTHEST = 50 * FRAME;

type Pitch = Extract<PlayEvent, { kind: "pitch" }>;

const checkReplay = (event: Pitch, onFirst: boolean) => {
  const steps = event.recorded!.steps;
  const struck = steps.find((s) => s.type === "struck");
  if (!struck?.path) throw Error("missing physical runner strike");
  const move = event.moves.find((m) => m.playerId === struck.runner)!;
  const i = steps.indexOf(struck);
  expect(steps.slice(0, i).findLast((s) => s.type === "threw")?.by).toBe(struck.by);
  expect(steps.slice(i + 1).find((s) => s.type === "fielded" || s.type === "out")?.type).toBe(
    "fielded",
  );
  const script = buildPlayScript(event, {
    ...{ stage: null, pacing: "realistic" },
    movement: currentMovement,
  });
  const impact = struck.path.strikes![0];
  expect(impact).toMatchObject({ kind: "runner", id: struck.runner });
  const blow = struck.path.startTick + impact.tick;
  const t = contactOf(script) + blow / 50;
  const runner = script.actors.find(({ role }) => role === roleOf(move))!;
  const [x, y, z] = sampleBall(script, t)!;
  const { pose, root } = sampleActor(runner, t);
  // In a slide the hips are well ahead of the spot where he went down.
  const [sin, cos] = [Math.sin(root.yaw), Math.cos(root.yaw)];
  const [right, , ahead] = pose.pelvis;
  const hips = [
    root.at[0] + right * cos + ahead * sin,
    root.at[1] - right * sin + ahead * cos,
  ] as const;
  expect(distance([x, z], hips)).toBeLessThan(0.9);
  expect(y).toBeLessThan(2);
  if (onFirst) {
    const at = ballAt(struck.path, blow);
    expect(distance([x, z], [at.x, at.z])).toBeLessThan(0.01);
    expect(Math.abs(y - at.height)).toBeLessThan(0.01);
    expect(distance(root.at, BAG_AT[1])).toBeLessThan(0.05);
  }
  for (let when = t - 0.3; when < t + 1; when += FRAME) {
    const [a, b] = [sampleBall(script, when)!, sampleBall(script, when + FRAME)!];
    expect(Math.hypot(...a.map((v, i) => v - b[i]))).toBeLessThan(FARTHEST);
  }
};

it("game 860068: a throw comes off the runner it hits and play continues to an out", async () => {
  const game = startEngineGame(860068, {}, await loadGameEngine());
  const all = new Map<number, PlayEvent>();
  game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
  const hits: number[] = [];
  for (const event of all.values()) {
    if (event.kind !== "pitch" || !event.recorded?.steps.some((s) => s.type === "struck")) continue;
    checkReplay(event, false);
    hits.push(event.seq);
  }
  expect(hits).toContain(292);
  const pitch = all.get(292);
  if (pitch?.kind !== "pitch") throw Error("missing pitch");
  expect(pitch.recorded?.steps.map((s) => s.type)).toEqual([
    "fielded",
    "threw",
    "struck",
    "fielded",
    "out",
  ]);
}, 60_000);

/** Two controlled errant outfield returns. Keep the initial play and the
 * intended receiver. Replace only the launched ball at the actual release.
 * The engine decides the strike, the bounce, the pickup and whether to run. */
it.each([
  { seed: 1039, prior: 0, speed: 34, height: 0.15, endsAt: 0 },
  { seed: 1092, prior: 1, speed: 33, height: 1, endsAt: 1 },
])(
  "game $seed: a throw strikes the batter standing at first before he finishes at base index $endsAt",
  async ({ seed, prior, speed, height, endsAt }) => {
    const fixture = startEngineGame(seed, {}, await loadGameEngine());
    const physics = await loadGamePhysics();
    for (let p = 0; p < prior; p++) fixture.pitch();
    const session = fixture.session();
    let game: Game = { ...session.running.game, held: [] };
    const events: GameEvent[] = [];
    for (let tick = 0; tick < 550; tick++) {
      const next = advance(game, { until: "tick", physics });
      events.push(...next.events);
      game = next.game;
      const threw = next.events.find((e) => e.type === "threw");
      if (!threw) continue;
      if (game.phase.at !== "live" || game.phase.play.ball.mode !== "thrown")
        throw Error("missing release");
      const ball = game.phase.play.ball;
      const release = ballAt(ball.path, ball.path.startTick);
      const [x, z] = BAG_AT[1];
      const dx = x - release.x,
        dz = z - release.z;
      // Aim through first, 1.5 m past the runner, with the original release height.
      const beyond = 1.5 / Math.hypot(dx, dz);
      const path = thrownPath(
        [release.x, release.z],
        [x + dx * beyond, z + dz * beyond],
        speed,
        0,
        ball.path.startTick,
        {
          targetHeight: height,
          releaseHeight: release.height,
          weather: game.setup.weather,
          physics,
        },
      );
      ball.path = path;
      events[events.indexOf(threw)] = { ...threw, path };
      const finish = () => advance(game, { until: "pitch", physics });
      const after = finish();
      expect(after.events).toEqual(finish().events);
      const shown = tellPlay(session, { ...after, events: [...events, ...after.events] }, physics);
      const pitch = shown.events.find((e) => e.kind === "pitch");
      if (!pitch) throw Error("missing pitch");
      expect(pitch.moves.find((m) => m.from === "batter")?.to).toBe(endsAt);
      checkReplay({ ...pitch, seq: 0 }, true);
      return;
    }
    throw Error("no outfield throw");
  },
);
