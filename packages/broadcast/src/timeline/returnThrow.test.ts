import * as random from "@blipit/engine/random";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { distance, FIRST, SECOND } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import {
  handPoint,
  sampleActor,
  sampleBall,
  sampleRoot,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { Director } from "../director/Director";
import { buildPlayScript } from "./buildScript";
import { spotOn, wayOf } from "./followTrack";
import { TICKS } from "./recordedBall";
import { THROW_SET } from "./scriptDraft";

const checkReturn = (
  script: ReturnType<typeof buildPlayScript>,
  fielder: string,
  label: string,
  director?: Director,
) => {
  let withRunner = 0;
  const cast = script.shots.find((s) => s.includeRunners);
  const throwIndex = script.ball.findIndex(
    (part, i) =>
      part.kind === "held" && part.by === fielder && script.ball[i + 1]?.kind === "flight",
  );
  expect(throwIndex, label).toBeGreaterThanOrEqual(0);
  const release = script.ball[throwIndex]!.t1;
  const caught = script.ball.slice(throwIndex + 1).find((part) => part.kind === "held");
  if (!caught) throw new Error(`No receiver for ${label}`);
  expect(cast).toBeDefined();
  expect(cast!.t - release).toBeGreaterThanOrEqual(0);
  expect(cast!.t - release).toBeLessThan(0.15);
  for (const aspect of [390 / 844, 16 / 9]) {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const rig = new CameraRig(camera);
    if (director) director.seekReplay(0);
    else if (aspect < 1) {
      camera.aspect = 16 / 9;
      rig.update({ script, time: cast!.t, replaying: false }, "auto", 1 / 30);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    const end = caught.t0 + 0.1;
    const replay = director?.replay();
    if (replay) {
      expect(replay.from).toBeLessThan(cast!.t);
      expect(replay.to).toBeGreaterThan(end);
    }
    // Run from the start of the clip so the preceding camera handoff is exercised too.
    const step = (replay?.rate ?? 1) / 30;
    for (let t = replay?.from ?? cast!.t; t < end; t += step) {
      const frame = director ? director.frame()! : { script, time: t, replaying: false };
      const { time } = frame;
      rig.update(frame, "auto", 1 / 30);
      director?.advance(1 / 30);
      if (time < cast!.t) continue;
      camera.updateMatrixWorld();
      const ball = sampleBall(script, time);
      const check = (p: Vector3, who: string) => {
        const { x, y, z } = p.project(camera);
        expect(
          Math.max(Math.abs(x), Math.abs(y), Math.abs(z)),
          `${label}, ${who} at ${time} on ${aspect}`,
        ).toBeLessThan(1);
      };
      if (ball) check(new Vector3(...ball), "ball");
      for (const actor of script.actors) {
        if (actor.role !== "batter" && !actor.role.startsWith("runner_")) continue;
        if (time < actor.visible[0] || time > actor.visible[1]) continue;
        if (actor.role !== "batter") withRunner++;
        const [x, z] = sampleRoot(actor, time).at;
        check(new Vector3(x, 0, z), actor.role);
        check(new Vector3(x, 2, z), actor.role);
      }
    }
  }
  return withRunner;
};

const checkManualReturn = (event: ReturnType<typeof buildPlayScript>["event"], label: string) => {
  const director = new Director("realistic");
  director.enqueue([event]);
  for (let i = 0; i < 400 && !director.snapshot().canReplay; i++) director.advance(0.2);
  director.startReplay();
  expect(director.snapshot().clip?.kind).toBe("manual");
  const replay = director.replay()!;
  expect(replay.script.hit?.fielder).toBe("RF");
  expect(replay.script.event).toBe(event);
  expect(checkReturn(replay.script, "RF", label, director)).toBeGreaterThan(0);
};

it("shows the forced runner on either outcome and follows the return after a drop in right", async () => {
  const engine = await loadGameEngine();
  const pitch = () => {
    const game = startEngineGame(37, {}, engine);
    game.arrange((now) => {
      now.pitchNo = 122;
      now.inning = 7;
      now.batting = 0;
      now.outs = 2;
      now.bases[0] = {
        id: now.teams[0].batting[5]!,
        pitcher: now.teams[1].fielders.P,
        earned: true,
      };
    });
    game.pitch();
    const event = game.events().findLast((e) => e.kind === "pitch");
    if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("No tracked pitch");
    const script = buildPlayScript(event, {
      stage: null,
      pacing: "realistic",
      movement: currentMovement(),
    });
    expect(script.hit?.fielder).toBe("RF");
    const run = script.shots.find((s) => s.kind === "runner" && s.subject === "runner_1");
    expect(run).toBeDefined();
    const actor = script.actors.find((a) => a.role === "runner_1")!;
    const left = (t: number) => distance(SECOND, sampleRoot(actor, t).at);
    expect(left(run!.t) - left(run!.t + 1)).toBeGreaterThan(4);
    return { event, script, run: run!, steps: event.recorded.steps };
  };
  const caught = pitch();
  expect(caught.event.endsHalf).toBe(true);
  // Change only the right fielder's glove roll. The engine owns the flight,
  // the force, the pickup and the decision to throw on the live ball.
  const dice = random.diceFor;
  const mistake = vi.spyOn(random, "diceFor").mockImplementation((seed, pitchNo) => {
    const rolls = dice(seed, pitchNo);
    return {
      ...rolls,
      chance: (...key) => (key[0] === "glove" && key[1] === "RF" ? 0 : rolls.chance(...key)),
    };
  });
  try {
    const { event, script, run, steps } = pitch();
    expect(event.result).toBe("reached_on_error");
    expect(run).toEqual(caught.run);
    const runner = event.before.baseRunnerIds[0];
    const second = steps.find((s) => s.type === "touched" && s.bag === 2 && s.runner === runner);
    const drop = steps.find((s) => s.type === "misplayed");
    if (second?.type !== "touched" || !drop) throw Error("Missing arrival or drop");
    const after = script.shots[script.shots.indexOf(run) + 1]!;
    expect(after).toMatchObject({ kind: "outfield_high", subject: "RF" });
    expect(run.t).toBeLessThan(contactOf(script) + second.tick / TICKS);
    expect(after.t).toBeLessThan(contactOf(script) + drop.tick / TICKS);
    expect(checkReturn(script, "RF", "two-out error")).toBeGreaterThan(0);
    checkManualReturn(event, "two-out error replay");
  } finally {
    mistake.mockRestore();
  }
}, 60_000);

it("keeps the scoring single to right in the manual replay", async () => {
  const engine = await loadGameEngine();
  const game = startEngineGame(37, {}, engine);
  game.arrange((now) => {
    now.pitchNo = 29;
    now.inning = 7;
    now.batting = 0;
    now.outs = 2;
    now.bases[1] = {
      id: now.teams[0].batting[5]!,
      pitcher: now.teams[1].fielders.P,
      earned: true,
    };
  });
  game.pitch();
  const event = game.events().findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("No tracked pitch");
  expect(event.result).toBe("single");
  expect(event.runs).toBe(1);
  expect(event.moves).toContainEqual({
    playerId: event.before.baseRunnerIds[1],
    from: 1,
    to: "home",
  });
  checkManualReturn(event, "scoring single replay");
}, 60_000);

it.each(["RF", "CF"] as const)(
  "carries a charging %s pickup into the throw with alternating planted feet",
  async (role) => {
    const game = startEngineGame(37, {}, await loadGameEngine());
    // A ground single to right, then a low fly caught on a charge in centre.
    if (role === "RF") {
      for (let i = 0; i < 30; i++) game.pitch();
    } else {
      game.arrange((now) => {
        now.pitchNo = 263;
        now.inning = 7;
        now.outs = 1;
        now.batting = 0;
        now.bases[0] = {
          id: now.teams[0].batting[5]!,
          pitcher: now.teams[1].fielders.P,
          earned: true,
        };
      });
      game.pitch();
    }
    const event = game.events().findLast((e) => e.kind === "pitch");
    if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Missing recorded pickup");
    const take = event.recorded.steps.find((s) => s.type === "fielded");
    const cast = event.recorded.steps.find((s) => s.type === "threw");
    if (!take || !cast || take.by !== cast.by) throw Error("Expected a clean return");
    expect(take.inAir).toBe(role === "CF");
    const script = buildPlayScript(event, {
      stage: null,
      pacing: "realistic",
      movement: currentMovement(),
    });
    const actor = script.actors.find((a) => a.playerId === take.by)!;
    expect(actor.role).toBe(role);
    const contact = contactOf(script);
    const t = contact + (take.touchTick ?? take.tick) / TICKS;
    const release = contact + cast.tick / TICKS;
    const set = release - THROW_SET;
    const way = wayOf(event.recorded.track, take.by, contact);
    const picked = sampleRoot(actor, t).at;
    const planted = sampleRoot(actor, set).at;
    const before = spotOn(way, t),
      after = spotOn(way, set);
    expect(distance(before, after)).toBeGreaterThan(0.35);
    for (const k of [0, 1] as const)
      expect(planted[k] - picked[k]).toBeCloseTo(after[k] - before[k], 2);
    const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    expect(gap(sampleBall(script, t)!, handPoint(actor, t, "glove"))).toBeLessThan(0.01);
    expect(gap(sampleBall(script, release)!, handPoint(actor, release, "throwing"))).toBeLessThan(
      0.01,
    );
    const frame = (time: number) => {
      const { pose, scale, root } = sampleActor(actor, time);
      const joints = jointsOf(pose);
      const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
      const foot = (which: "l" | "r") => toWorld(root, scale, solePoint(feet, which));
      return { l: foot("l"), r: foot("r"), pelvis: toWorld(root, scale, pose.pelvis) };
    };
    // Measure the solved skeleton. A root sliding forward over two fixed poses fails
    // even if the ball is perfectly in the glove and the throw is on time.
    const steps = Array.from({ length: Math.floor((set - t) * 120) + 1 }, (_, n) =>
      frame(t + n / 120),
    );
    for (const side of ["l", "r"] as const) {
      expect(Math.max(...steps.map((s) => s[side][1]))).toBeGreaterThan(0.03);
      expect(gap(steps[0]![side], steps.at(-1)![side])).toBeGreaterThan(0.2);
    }
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1]!,
        b = steps[i]!;
      expect(gap(a.pelvis, b.pelvis)).toBeLessThan(0.05);
      const supported = (["l", "r"] as const).some(
        (side) => Math.abs(b[side][1]) < 0.006 && gap(a[side], b[side]) < 0.006,
      );
      expect(supported, `gather frame ${i}`).toBe(true);
    }
    const lead = actor.throws === "R" ? "l" : "r";
    const final = frame(release)[lead];
    expect(Math.abs(final[1])).toBeLessThan(0.005);
    expect(gap(frame(release - 0.08)[lead], final)).toBeLessThan(0.01);
  },
  45_000,
);

it("keeps the return throw and advancing runners in the TV picture, including portrait", async () => {
  const engine = await loadGameEngine();
  const game = startEngineGame(37, {}, engine);
  let straight = 0,
    returns = 0,
    withRunner = 0;
  for (let i = 0; i < 500 && !game.view().gameOver; i++) {
    const previous = game.events().at(-1)?.seq ?? -1;
    game.pitch();
    const event = game.events().findLast((e) => e.seq > previous && e.kind === "pitch");
    if (
      event?.kind !== "pitch" ||
      event.result !== "single" ||
      !event.recorded?.track ||
      event.outs
    )
      continue;
    const script = buildPlayScript(event, {
      stage: null,
      pacing: "realistic",
      movement: currentMovement(),
    });
    const fielder = script.hit?.fielder;
    if (!fielder?.endsWith("F")) continue;
    // The recorded runner holds at first. Check the run-out even after the camera cuts away.
    const track = event.recorded.track;
    const column = track.who.indexOf(event.batterId) * 2;
    expect(column).toBeGreaterThanOrEqual(0);
    const last = track.rows.at(-1)!;
    if (
      Math.hypot(last[column] / 100 - FIRST[0], last[column + 1] / 100 - FIRST[1]) < 0.5 &&
      track.rows.every((row) => row[column + 1] / 100 > FIRST[1] - 1)
    ) {
      const hitter = script.actors.find((actor) => actor.role === "batter")!;
      let through = 0;
      for (let t = 0; t < script.duration; t += 1 / 30) {
        const [x, z] = sampleRoot(hitter, t).at;
        if (z >= FIRST[1]) continue;
        through = Math.max(through, (x - FIRST[0] - (z - FIRST[1])) / Math.SQRT2);
        expect((FIRST[0] - x + FIRST[1] - z) / Math.SQRT2).toBeLessThan(1.5);
      }
      expect(through).toBeGreaterThan(3);
      straight++;
    }
    withRunner += checkReturn(script, fielder, `pitch ${i + 1}`);
    returns++;
  }
  expect(straight).toBeGreaterThan(0);
  expect(returns).toBeGreaterThan(0);
  expect(withRunner).toBeGreaterThan(0);
}, 60_000);
