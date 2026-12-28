import { BAG_HALF, distance, SECOND } from "@blipit/scene3d/field/geometry";
import { getMotionInfo, jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { Director } from "../director/Director";
import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import { projectRunnerBreak } from "./runnerBreak.testHelper";

const scripts = new Map<number, PlayScript>();
beforeAll(() => {
  // Carry the actual field from the prior play into each delivery.
  const game = startEngineGame(8);
  const director = new Director("realistic");
  const events = new Map<number, PlayEvent>();
  for (let i = 0; i < 200 && !events.has(155); i++) {
    game.pitch();
    for (const event of game.events()) events.set(event.seq, event);
  }
  for (const event of events.values()) {
    director.enqueue([event]);
    if ([56, 57, 150, 153, 154, 155].includes(event.seq)) {
      const script = director.frame()!.script;
      expect(script.event.seq).toBe(event.seq);
      scripts.set(event.seq, script);
    }
    for (let i = 0; i < 1800 && director.snapshot().canSkip; i++) director.advance(0.2);
  }
}, 60000);

const releaseOf = (script: PlayScript) => {
  const pitcher = script.actors.find((a) => a.role === "P")!;
  const stretch = pitcher.segments.find((s) => s.motion === "pitch_stretch")!;
  return stretch.t0 + getMotionInfo(stretch.motion, stretch.params).markers.release!;
};

const player = (script: PlayScript) => script.actors.find((a) => a.role === "runner_1")!;
const position = (actor: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(actor, t);
  const [x, , z] = toWorld(root, scale, pose.pelvis);
  return [x, z] as const;
};
const plant = (actor: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(actor, t);
  const joints = jointsOf(pose);
  const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
  return (["l", "r"] as const)
    .map((side) => toWorld(root, scale, solePoint(feet, side)))
    .filter(
      ([x, y, z]) =>
        Math.abs(x - SECOND[0]) + Math.abs(z - SECOND[1]) < Math.SQRT2 * BAG_HALF &&
        Math.abs(y - 0.064) < 0.001,
    );
};

it("carries the signed jump into the recorded second-base plant without changing the telecast", () => {
  const script = scripts.get(150)!;
  const { event } = script;
  if (event.kind !== "pitch" || !event.recorded?.runnerBreak) throw Error("Missing H3 jump");
  const jump = event.recorded.runnerBreak;
  expect(jump).toMatchObject({ from: 1, runner: "H3", source: "tracked" });
  const release = releaseOf(script);
  const zero = release + event.recorded.flight.arrives + (event.recorded.launch?.after ?? 0);
  const start = zero + jump.samples[0][0];
  expect(start - release).toBeCloseTo(-1.0584705732, 6);
  const next = projectRunnerBreak(script, release);
  expect(next).not.toBe(script);
  const runner = player(next),
    old = player(script);
  expect({ ...next, actors: script.actors }).toEqual(script);
  expect(next.actors.filter((a) => a !== runner)).toEqual(script.actors.filter((a) => a !== old));
  expect(sampleActor(runner, 0)).toEqual(sampleActor(old, 0));
  const touch = runner.secondBasePlant!;
  expect(touch).toBeCloseTo(script.thrownAt! + 90 / 50, 6);
  for (const [t, x, z] of jump.samples) {
    expect(distance(sampleRoot(runner, zero + t).at, [x, z])).toBeLessThan(0.0001);
  }
  const before = sampleRoot(runner, zero - 0.0001),
    after = sampleRoot(runner, zero + 0.0001);
  expect(Math.abs(before.speed - after.speed)).toBeLessThan(0.5);
  let brake = 0,
    peak = 0;
  const shuffle = runner.segments.find((s) => s.motion === "field_shuffle")!;
  let prev = position(runner, shuffle.t0 - 0.1);
  for (let i = 0; i < (touch + 0.4 - shuffle.t0) * 100; i++) {
    const t = shuffle.t0 - 0.09 + i / 100;
    const here = position(runner, t);
    peak = Math.max(peak, distance(prev, here) * 100);
    if (t >= start)
      brake = Math.max(
        brake,
        (sampleRoot(runner, t).speed - sampleRoot(runner, t + 0.2).speed) / 0.2,
      );
    prev = here;
  }
  expect(shuffle.t1).toBeLessThan(start);
  expect(sampleRoot(runner, start - 0.1).speed).toBeLessThan(0.01);
  expect(Math.abs(after.speed - Math.hypot(...jump.velocity))).toBeLessThan(0.5);
  expect(peak).toBeLessThan(11.5);
  expect(brake).toBeLessThanOrEqual(11);
  expect(plant(runner, touch - 0.02)).toHaveLength(0);
  const [foot] = plant(runner, touch);
  expect(foot).toBeDefined();
  for (let i = 1; i <= 50; i++) {
    const [nextFoot] = plant(runner, touch + i / 50);
    expect(nextFoot).toBeDefined();
    expect(Math.hypot(...nextFoot.map((v, j) => v - foot[j]))).toBeLessThan(0.005);
  }
  expect(sampleRoot(runner, touch + 0.4).at).toEqual(sampleRoot(old, touch + 0.4).at);
});

it("leaves incomplete tracks, other players and short cuts alone", () => {
  const script = scripts.get(150)!;
  const { event } = script;
  if (event.kind !== "pitch" || !event.recorded?.runnerBreak) throw Error("Missing jump");
  const { runnerBreak } = event.recorded;
  for (const data of [
    undefined,
    { ...runnerBreak, runner: "H4" },
    { ...runnerBreak, samples: runnerBreak.samples.slice(1, -1) },
    { ...runnerBreak, samples: [...runnerBreak.samples].reverse() },
    {
      ...runnerBreak,
      samples: runnerBreak.samples.filter(
        ([t]) => Math.abs(t + event.recorded!.flight.arrives) > 1e-6,
      ),
    },
    { ...runnerBreak, velocity: [0, 0] as [number, number] },
  ]) {
    const copy = {
      ...script,
      event: { ...event, recorded: { ...event.recorded, runnerBreak: data } },
    };
    expect(projectRunnerBreak(copy, releaseOf(copy))).toBe(copy);
  }
  const resumed = buildPlayScript(event, { stage: null, pacing: "realistic" });
  const release = releaseOf(resumed);
  const joined = projectRunnerBreak(resumed, release);
  expect(joined).not.toBe(resumed);
  expect(sampleActor(player(joined), 0)).toEqual(sampleActor(player(resumed), 0));
  expect(player(joined).secondBasePlant).toBe(player(resumed).secondBasePlant);
  expect(sampleRoot(player(joined), release).at).toEqual(
    sampleRoot(player(projectRunnerBreak(script, releaseOf(script))), releaseOf(script)).at,
  );
  const fast = buildPlayScript(event, { stage: null, pacing: "fast" });
  expect(projectRunnerBreak(fast, releaseOf(fast))).toBe(fast);
});

it("does not expose a selective early break to viewers", () => {
  // Compare otherwise identical pitches with and without the transient samples.
  for (const seq of [56, 57, 150, 153, 154, 155]) {
    const { event } = scripts.get(seq)!;
    if ((event.kind !== "pitch" && event.kind !== "steal") || !event.recorded)
      throw Error("Missing attempt");
    const jump = event.recorded.runnerBreak;
    const expected = [56, 154].includes(seq) ? undefined : seq === 153 ? "projected" : "tracked";
    expect(jump?.source).toBe(expected);
    const old = { ...event, recorded: { ...event.recorded, runnerBreak: undefined } };
    const options = { stage: null, pacing: "realistic" } as const;
    const plain = buildPlayScript(old, options);
    const now = buildPlayScript(event, options);
    expect(now.actors).toEqual(plain.actors);
    expect(now.shots).toEqual(plain.shots);
    expect(now.cues).toEqual(plain.cues);
    expect(now.duration).toBe(plain.duration);
    expect(now.revealAt).toBe(plain.revealAt);
    if (jump) {
      const source = scripts.get(seq)!;
      const result = projectRunnerBreak(source, releaseOf(source));
      const a = result.actors.find(
        (a) => a.playerId === jump.runner && a.role.startsWith("runner"),
      )!;
      const origin = source.actors.find((r) => r.role === a.role)!;
      const set = source.actors
        .find((actor) => actor.role === "P")!
        .segments.findLast((s) => s.motion === "pitch_set" && s.t0 < releaseOf(source))!.t0;
      // This asymmetry is the reason the candidate stays out of buildPlayScript.
      // The committed foul and steals still lack a safe single-leg finish.
      const changed = distance(sampleRoot(a, set).at, sampleRoot(origin, set).at);
      if (seq === 150) expect(changed).toBeCloseTo(2.1022741193, 6);
      else {
        expect(result).toBe(source);
        expect(changed).toBe(0);
      }
    }
  }
});
