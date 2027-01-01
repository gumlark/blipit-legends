import { advance, ballAt, thrownPath } from "@blipit/engine";
import { BAG_AT, replayContact } from "@blipit/engine/testing";
import { distance } from "@blipit/scene3d/field/geometry";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement, loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { tellPlay } from "@feat/gameplay/engineAdapter/simulation";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { recordedGame } from "@test/helpers/recordedGame";
import throws from "@test/plays/throws-into-runners.json";

import { buildPlayScript } from "../timeline/buildScript";
import { roleOf } from "../timeline/inPlay";
import { outfieldHits } from "./outfieldHits.testHelper";
import { recordedPitch } from "./recordedPitch.testHelper";
import { beforeThrowAtFirst } from "./throwAtFirst.testHelper";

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
  expect(runner.playerId).toBe(struck.runner);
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
  const engine = await loadGameEngine();
  const game = startEngineGame(860068, {}, engine);
  const all = new Map<number, PlayEvent>();
  game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
  // A sidestep on event 150 now costs the batter time before his shoe touches
  // first. The run scores and changes who is batting later in the game.
  const earlier = all.get(150);
  if (earlier?.kind !== "pitch") throw Error("missing first-base play");
  expect(earlier.runs).toBe(1);
  expect(earlier.recorded?.steps).toContainEqual(
    expect.objectContaining({ type: "touched", runner: "H9", bag: 1, tick: 222 }),
  );
  for (const event of all.values()) {
    if (event.kind === "pitch" && event.recorded?.steps.some((s) => s.type === "struck"))
      checkReplay(event, false);
  }

  // Check the old recording independently of the new game's batting order.
  const saved = await recordedGame(860068, 278);
  const hits = saved
    .filter((e) => e.kind === "pitch" && e.recorded?.steps.some((s) => s.type === "struck"))
    .map((e) => e.seq);
  expect(hits).toContain(292);
  const original = saved.find((e) => e.seq === 292);
  if (original?.kind !== "pitch") throw Error("missing recorded throw");
  checkReplay(original, false);

  // Play the original pitch again, starting before pitch selection. The old
  // result, flight, runner track and final out are never supplied to advance.
  const fixture = startEngineGame(860068, {}, engine);
  const physics = await loadGamePhysics();
  const start: Game = { ...fixture.session().running.game, ...structuredClone(beforeThrowAtFirst) };
  const { events } = advance(start, { until: "pitch", physics });
  const over = events.find((e) => e.type === "playOver");
  expect(over).toMatchObject({ batter: "H1", pitcher: "A-arm4", pitchNo: 278 });
  // Compare all coordinates in the save's representation (JSON writes -0 as 0).
  expect(JSON.stringify(over?.track)).toBe(JSON.stringify(original.recorded?.track));
  const steps = events.filter(
    (e) =>
      e.type === "fielded" ||
      e.type === "threw" ||
      e.type === "struck" ||
      e.type === "out" ||
      e.type === "touched" ||
      e.type === "fell" ||
      e.type === "misplayed" ||
      e.type === "missed" ||
      e.type === "ballOver",
  );
  expect(JSON.stringify(steps)).toBe(JSON.stringify(original.recorded?.steps));
  expect(steps.map((s) => s.type)).toEqual(["fielded", "threw", "struck", "fielded", "out"]);
}, 60_000);

/** Two controlled errant outfield returns. Keep the initial play and the
 * intended receiver. Replace only the launched ball at the actual release.
 * The engine decides the strike, the bounce, the pickup and whether to run. */
it.each([
  { seed: 1039 as const, by: "H6", speed: 34, height: 0.15, endsAt: 0 },
  { seed: 1092 as const, by: "H8", speed: 33, height: 1, endsAt: 1 },
])(
  "game $seed: a throw strikes the batter standing at first before he finishes at base index $endsAt",
  async ({ seed, by, speed, height, endsAt }) => {
    const fixture = startEngineGame(seed, {}, await loadGameEngine());
    const physics = await loadGamePhysics();
    fixture.arrange((now) => {
      now.inning = 1;
      now.batting = 0;
      if (seed === 1092) {
        // The first pitch was a cutter outside to the leadoff hitter.
        now.pitchNo = 1;
        now.balls = 1;
        Object.assign(now.teams[1], { pitches: 1, thisHalf: 1 });
        now.thrown = [{ kind: "cutter", spot: { x: -1.2077, y: -0.6355 }, call: "ball" }];
      }
    });
    const session = fixture.session();
    const contact = replayContact(
      { ...session.running.game, held: [] },
      outfieldHits[seed],
      physics,
    );
    let game = contact.game;
    const events = contact.events;
    for (let tick = 0; tick < 550; tick++) {
      const next = advance(game, { until: "tick", physics });
      events.push(...next.events);
      game = next.game;
      const threw = next.events.find((e) => e.type === "threw");
      if (!threw) continue;
      expect(threw).toMatchObject({ by, to: 2 });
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

it.each([
  { seed: 1, seq: 295, hit: "A1" },
  { seed: 43, seq: 171, hit: "A7" },
])(
  "game $seed, event $seq: the throw comes off $hit where the runner is seen",
  async ({ seed, seq, hit }) => {
    const event = await recordedPitch(throws, { seed, seq });
    const steps = event.recorded!.steps;
    const struck = steps.find((step) => step.type === "struck");
    if (!struck) throw new Error("Missing the throw into the runner");
    expect(steps).toContainEqual(expect.objectContaining({ type: "threw", by: struck.by, to: 1 }));
    expect(struck.runner).toBe(hit);
    checkReplay(event, false);
  },
);
