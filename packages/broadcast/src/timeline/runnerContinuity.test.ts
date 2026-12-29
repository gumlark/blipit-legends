import { distance, HOME, SECOND } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";
import { recordedGame } from "@test/helpers/recordedGame";

import { runBases } from "./baserunning";
import { buildPlayScript } from "./buildScript";
import { wayOf } from "./followTrack";
import { TICKS } from "./recordedBall";
import { ScriptDraft } from "./scriptDraft";

const play = async (seed: number, pitch: number, kind: "pitch" | "steal" = "pitch") => {
  const event = recordedGame(seed, pitch, await loadGameEngine()).findLast((e) => e.kind === kind);
  if ((event?.kind !== "pitch" && event?.kind !== "steal") || !event.recorded?.track)
    throw Error(`Missing ${kind} in game ${seed} at pitch ${pitch}`);
  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement(),
  });
  const zero = script.ball.find((s) => s.kind === "flight")!.t1;
  return {
    actors: script.actors,
    zero,
    track: event.recorded.track,
    result: event.kind === "pitch" ? event.result : null,
  };
};

// Measure the body, including the travel built into the break and the slide.
// Those clips hand off to the next root at the same instant.
const hips = (actor: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(actor, t);
  const [x, , z] = toWorld(root, scale, pose.pelvis);
  return [x, z] as const;
};
const speeds = (actor: ActorTrack, from: number, to: number, dt = 1 / TICKS) => {
  const values: number[] = [];
  let last = hips(actor, from);
  for (let i = 1; from + i * dt <= to + 1e-6; i++) {
    const now = hips(actor, from + i * dt);
    values.push(distance(last, now) / dt);
    last = now;
  }
  return values;
};

it("runs through first on an ordinary groundout, then slows down", async () => {
  const { actors, zero, result } = await play(5, 4);
  expect(result).toBe("ground_out");
  const hitter = actors.find((a) => a.role === "batter")!;
  const through = hitter.segments.find((s) => s.motion === "run")!.t1;
  const pace = speeds(hitter, zero + 2, through, 0.1);
  expect(Math.min(...pace)).toBeGreaterThan(7);
  expect(Math.max(...pace)).toBeLessThan(10.5);
  expect(Math.max(...speeds(hitter, through + 1, through + 1.5, 0.1))).toBeLessThan(5);
}, 45000);

it.each([
  // Two out in the bottom of the sixth: the runner scores standing.
  // With the near-edge force clock he is home four pitches earlier.
  [1, 230],
  [145, 33],
])(
  "uses the recorded jump from third on the race home, %i/%i",
  async (seed, pitch) => {
    const { actors, zero, track } = await play(seed, pitch);
    const runner = actors.find((a) => a.role === "runner_3")!;
    const way = wayOf(track, runner.playerId, zero);
    expect(way.some(({ at }) => distance(at, HOME) < 1.5)).toBe(true);
    const moving = way.find(({ at }) => distance(at, way[0].at) > 0.05)!;
    const run = runner.segments.find((s) => s.motion === "run")!;
    expect(run.t0).toBeLessThanOrEqual(moving.t);
    expect(Math.max(...speeds(runner, run.t0, run.t1, 0.5))).toBeLessThan(10);
  },
  45000,
);

it("keeps the last stride into a headfirst slide at fractional script times", () => {
  // A shortened recording of 32/298. Adding the duration to the start
  // can put the final run key just past takeoff through roundoff.
  const draft = new ScriptDraft(makeMatchupState());
  const runner = draft.add({
    role: "runner_1",
    team: 0,
    playerId: "A1",
    side: "R",
    at: [17, -21.8],
    yaw: -1,
    idle: "runner_lead",
    equipment: { glove: "none", head: "helmet" },
  });
  const zero = 7.34;
  runBases(draft, "runner_1", {
    from: 0,
    to: 2,
    finish: "slide",
    start: zero + 0.7,
    arrive: zero + 447 / TICKS,
    recordedSlide: {
      zero,
      track: {
        runner: "A1",
        bag: 3,
        kind: "head",
        start: 433,
        way: 1,
        points: [
          [433, -1745, -2133],
          [446, -1884, -1986],
          [447, -1885, -1985],
        ],
      },
    },
  });
  const dive = runner.track.segments.find((s) => s.motion === "slide_head")!.t0;
  expect(Math.min(...speeds(runner.track, dive - 0.2, dive + 0.1, 0.05))).toBeGreaterThan(5);
});

it("brakes toward first on a quick lineout before turning back to the dugout", async () => {
  const { actors, zero, result } = await play(5, 108);
  expect(result).toBe("line_out");
  const hitter = actors.find((a) => a.role === "batter")!;
  const start = hitter.segments.findLast((s) => s.motion === "bat_drop_run")!.t1;
  expect(Math.max(...speeds(hitter, zero + 1, start + 1))).toBeLessThan(9);
  expect(hips(hitter, start + 0.5)[0]).toBeGreaterThan(hips(hitter, start)[0] + 1);
}, 45000);

it.each([
  [10, 129, "runner_2"],
  [49, 49, "runner_1"],
] as const)(
  "brakes at the recorded reversal and restarts once before diving back, %i/%i",
  async (seed, pitch, role) => {
    const { actors, zero, track } = await play(seed, pitch);
    const slide = track.slides!.find((s) => s.bag === 2 && s.way === -1)!;
    expect(slide.kind).toBe("head");
    const runner = actors.find((a) => a.playerId === slide.runner)!;
    expect(runner.role).toBe(role);
    const way = wayOf(track, runner.playerId, zero);
    const approach = way.filter((s) => s.t > zero + slide.start / TICKS - 3.5);
    const turn = approach.reduce((a, b) =>
      distance(a.at, SECOND) > distance(b.at, SECOND) ? a : b,
    );
    const dive = runner.segments.find((s) => s.motion === "slide_head")!.t0;
    // The recording itself shows a reversal. This acceleration is warranted.
    expect(distance(hips(runner, turn.t), turn.at)).toBeLessThan(0.5);
    expect(Math.max(...speeds(runner, turn.t - 0.1, turn.t + 0.1))).toBeLessThan(3);
    const pace = speeds(runner, zero, dive);
    expect(Math.max(...pace)).toBeLessThan(11.5);
    if (role === "runner_2") {
      // The fly sends the runner back to tag up before a second break.
      // Check the earlier plant too, allowing for the shorter staged lead.
      const tag = way.find(({ at }) => distance(at, SECOND) < 0.05)!;
      const first = way
        .filter(({ t }) => t < tag.t)
        .reduce((a, b) => (distance(a.at, SECOND) > distance(b.at, SECOND) ? a : b));
      expect(distance(hips(runner, first.t), SECOND)).toBeGreaterThan(
        distance(hips(runner, zero), SECOND) + 0.5,
      );
      expect(Math.max(...speeds(runner, first.t - 0.1, first.t + 0.1))).toBeLessThan(3);
      expect(distance(hips(runner, tag.t), SECOND)).toBeLessThan(0.4);
      // A turn should never add three metres per second in 80 ms.
      const ticks = Math.round(0.08 * TICKS);
      expect(Math.max(...pace.slice(ticks).map((speed, i) => speed - pace[i]))).toBeLessThan(3);
    }
    expect(Math.min(...speeds(runner, dive - 0.4, dive, 0.1))).toBeGreaterThan(4);
  },
  45000,
);

it.each([
  [38, 25, "head", "steal", 2, true],
  [33, 99, "head", "pitch", 2, false],
  [140, 67, "feet", "pitch", 4, false],
  [3, 214, "hook", "pitch", 3, false],
  [211, 35, "hook", "pitch", 2, true],
] as const)(
  "carries the run into a measured slide, %i/%i %s %s",
  async (seed, pitch, style, kind, bag, overslide) => {
    const { actors, zero, track } = await play(seed, pitch, kind);
    const slide = track.slides!.find((s) => s.kind === style)!;
    expect(slide.contact).toBeDefined();
    expect(slide.bag).toBe(bag);
    if (overslide) expect(slide.retouch).toBeGreaterThan(slide.lost!);
    const actor = actors.find((a) => a.playerId === slide.runner)!;
    const segment = actor.segments.find((s) => s.motion === `slide_${style}`)!;
    const touch = segment.t0 - segment.offset + getMotionInfo(segment.motion).markers.touch!;
    expect(touch).toBeCloseTo(zero + slide.contact! / TICKS, 5);
    const start =
      kind === "steal" ? actor.segments.find((s) => s.motion === "runner_break")!.t0 : zero;
    expect(Math.max(...speeds(actor, start, touch + 0.5))).toBeLessThan(11.5);
    // Sliding through the bag should not stop the hips and fire them forward again.
    const braking = speeds(actor, touch - 0.5, touch, 0.1);
    expect(Math.max(...braking.slice(1).map((v, i) => v - braking[i]))).toBeLessThan(1.2);
    if (slide.retouch !== undefined) {
      const reached = zero + slide.retouch / TICKS;
      expect(Math.max(...speeds(actor, reached - 0.05, reached + 0.15))).toBeLessThan(4);
    }
  },
  45000,
);

it("keeps the hitter moving through the turn at first on a double", async () => {
  const { actors, zero, result } = await play(140, 67);
  expect(result).toBe("double");
  const hitter = actors.find((a) => a.role === "batter")!;
  const pace = speeds(hitter, zero + 2.6, zero + 5.6, 0.1);
  expect(Math.max(...pace)).toBeLessThan(10);
  expect(Math.min(...pace)).toBeGreaterThan(6);
}, 45000);
