import { BAG_HALF, bagInset, BASES } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { palmPoint, solePoint } from "@blipit/scene3d/motion/reach";
import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { handPoint, sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { Line3, PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { Director } from "../director/Director";
import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";

const attempt = (seed: number, outs = 0) => {
  const game = startEngineGame(seed);
  game.pitch();
  game.arrange((now) => {
    Object.assign(now, { balls: 2, strikes: 1, outs, asked: ["met"] });
    const on = (id: string) => ({ id, pitcher: "H-arm1", earned: true });
    now.bases = [on("A9"), null, null];
    if (seed === 13) now.going = "A9";
    if (seed === 29) now.bases = [null, on("A9"), null];
    if (seed === 449 || seed === 77168) now.bases = [null, null, on("A9")];
    if (seed === 3716) {
      now.disengagements = 2;
      now.bases = [on("A8"), null, on("A9")];
    }
  });
  game.pitch();
  const event = game.events().at(-1)!;
  if (event.kind !== "pickoff") throw Error("Expected a throw before delivery");
  return event;
};

const measure = (event: ReturnType<typeof attempt>) => {
  const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
  const cues = script.cues.filter((c) => c.kind === "booth");
  expect(cues.map((c) => c.kind === "booth" && c.beat)).toEqual(
    event.endsGame ? ["contact", "result", "final"] : ["contact", "result"],
  );
  const release = cues[0].t;
  const zero = release - event.pickoff.releaseTick / TICKS;
  const when = (tick: number) => zero + tick / TICKS;
  expect(script.thrownAt).toBeUndefined();
  expect(script.actors.flatMap((a) => a.segments.map((s) => s.motion))).not.toContain(
    "pitch_stretch",
  );
  expect(script.actors.flatMap((a) => a.segments.map((s) => s.motion))).not.toContain("bat_take");
  expect(script.ball.find((s) => s.kind === "flight")?.t0).toBeCloseTo(release, 8);
  const pitcher = script.actors.find((a) => a.role === "P")!;
  const fingers = handPoint(pitcher, release, "throwing");
  expect(
    new Vector3(...sampleBall(script, release)!).distanceTo(new Vector3(...fingers)),
  ).toBeLessThan(0.002);
  expect(cues[1].t).toBeGreaterThanOrEqual(script.revealAt);
  expect(cues[1].t).toBeLessThan(script.duration);
  expect(script.shots.every((s) => s.t >= 0 && s.t < script.duration)).toBe(true);
  return { script, release, zero, when };
};

it.each(
  [13, 29, 449, 2077, 1461, 178, 3716, 77168].flatMap((seed) =>
    [0, 160, 215].map((heightCm) => ({ seed, heightCm })),
  ),
)(
  "plays the recorded race before showing the result, seed $seed, height $heightCm",
  ({ seed, heightCm }) => {
    const event = attempt(seed);
    if (heightCm) {
      const runner = event.before.playerOverrides![0][event.pickoff.runner];
      runner.physical = { ...runner.physical, heightCm, bulk: 0, softness: 0.2 };
    }
    const { script, zero, when } = measure(event);
    const m = event.pickoff;
    const runner = script.actors.find((a) => a.role === "runner_" + m.base)!;
    const fielder = script.actors.find((a) => a.playerId === m.receiver)!;
    const touch = when(m.returnTick);
    const bag = BASES[m.base - 1];
    const bx = bag[0] + bagInset(m.base),
      bz = bag[1];
    const gapToBag = ([x, , z]: readonly number[]) =>
      (Math.abs(x - bx) + Math.abs(z - bz)) / Math.SQRT2;
    const at = (t: number) => {
      const r = sampleActor(runner, t),
        j = jointsOf(r.pose);
      return toWorld(
        r.root,
        r.scale,
        m.dive
          ? palmPoint({ ...r.pose, handL: j.hand_l }, "l")
          : solePoint({ ...r.pose, footL: j.foot_l }, "l"),
      );
    };
    expect(gapToBag(at(touch))).toBeLessThan(BAG_HALF);
    if (m.dive) {
      // Palm centre is a hand thickness above the 64 mm base.
      expect(at(touch)[1]).toBeCloseTo(0.082, 2);
      expect(gapToBag(at(touch + 0.2))).toBeLessThan(BAG_HALF);
    } else expect(at(touch)[1]).toBeLessThan(0.065);
    expect(gapToBag(at(touch - 1 / TICKS))).toBeGreaterThan(BAG_HALF);
    if (m.dive) {
      const slide = runner.segments.find((s) => s.motion === "slide_head")!;
      expect(slide.t0).toBeGreaterThanOrEqual(when(m.readTick!));
      expect(slide.t0 + slide.returnDive!.fall).toBeCloseTo(touch, 7);
      expect(slide.returnDive!.fall).toBeGreaterThanOrEqual(0.62 / 1.5);
      expect(slide.t1 - slide.t0).toBeCloseTo(slide.returnDive!.fall + slide.returnDive!.rise, 6);
    }

    let last = Infinity;
    for (let t = zero; t < touch; t += 1 / TICKS) {
      const now = sampleActor(runner, t);
      const hip = toWorld(now.root, now.scale, now.pose.pelvis);
      const dist = Math.hypot(hip[0] - bx, hip[2] - bz);
      expect(dist - last).toBeLessThan(0.06);
      last = dist;
    }
    if (m.tagPoint && m.tagTick !== null) {
      const glove = handPoint(fielder, when(m.tagTick), "glove");
      const hand = new Vector3(...glove);
      const r = sampleActor(runner, when(m.tagTick));
      const j = jointsOf(r.pose);
      const arms = m.dive
        ? [
            [j.hand_l, j.lowerarm_l],
            [j.hand_r, j.lowerarm_r],
          ]
        : [
            [j.thigh_l, j.calf_l],
            [j.thigh_r, j.calf_r],
          ];
      const towards = arms.map(([a, b]) =>
        new Line3(
          new Vector3(...toWorld(r.root, r.scale, a)),
          new Vector3(...toWorld(r.root, r.scale, b)),
        )
          .closestPointToPoint(hand, true, new Vector3())
          .distanceTo(hand),
      );
      expect(Math.min(...towards)).toBeLessThan(0.09);
      expect(script.ball.at(-1)!.t0).toBeCloseTo(when(m.catchTick), 7);
      const gloveAtCatch = handPoint(fielder, when(m.catchTick), "glove");
      const approaching = sampleBall(script, when(m.catchTick) - 1e-5)!;
      expect(new Vector3(...approaching).distanceTo(new Vector3(...gloveAtCatch))).toBeLessThan(
        0.002,
      );
      if (m.result === "out") expect(gapToBag(at(when(m.tagTick)))).toBeGreaterThan(BAG_HALF);

      expect(script.revealAt).toBeGreaterThan(when(m.tagTick));
      expect(script.ball.at(-1)).toMatchObject({ kind: "held", by: fielder.role });
      expect(script.cues.filter((c) => c.kind === "umpire")).toMatchObject([
        { call: m.result === "out" ? "out" : "safe" },
      ]);
    } else {
      expect(m.miss).toBeTruthy();
      expect(script.cues.some((c) => c.kind === "umpire")).toBe(false);
      const recovery = when(m.recoveryTick!);
      if (m.miss === "drop") {
        const t = when(m.catchTick);
        const pocket = handPoint(fielder, t, "glove");
        expect(
          new Vector3(...sampleBall(script, t)!).distanceTo(new Vector3(...pocket)),
        ).toBeLessThan(0.02);
        expect(fielder.ballInGlove).toContainEqual([t, expect.closeTo(t + 0.02)]);
      }
      expect(script.ball.at(-1)).toMatchObject({ kind: "held", by: m.recoveredBy, t0: recovery });
      const backup = script.actors.find((a) => a.role === m.recoveredBy)!;
      const finalPoint = new Vector3(...sampleBall(script, recovery - 1e-5)!);
      const gloveAtPickup = new Vector3(...handPoint(backup, recovery, "glove"));
      expect(finalPoint.distanceTo(gloveAtPickup)).toBeLessThan(0.02);
      expect(
        script.ball.some((s) => s.kind === "held" && s.t0 >= when(m.catchTick) && s.t0 < recovery),
      ).toBe(false);
      expect(script.revealAt).toBeGreaterThanOrEqual(recovery);
    }
    if (event.runs > 0) {
      if (m.result === "excessDisengagement") expect(script.revealAt).toBeGreaterThan(touch + 6);
      else expect(script.revealAt).toBeGreaterThanOrEqual(when(m.advanceTick!));
      expect(script.highlight[1]).toBeGreaterThan(script.revealAt);
    }
    if (m.advanceTick !== undefined)
      expect(script.revealAt).toBeGreaterThanOrEqual(when(m.advanceTick));
    if (m.result !== "out") expect(script.revealAt).toBeGreaterThanOrEqual(touch);
  },
);

it.each([390 / 844, 16 / 9])("keeps the ball and returning runner on TV at aspect %f", (aspect) => {
  for (const seed of [13, 2077, 1461, 178, 3716, 29, 449, 77168]) {
    const event = attempt(seed);
    const { script, zero, when } = measure(event);
    const { base, returnTick, miss } = event.pickoff;
    const runner = script.actors.find((a) => a.role === "runner_" + base)!;
    const umpire = script.actors.find(
      (a) => a.role === "ump_" + ["first", "second", "third"][base - 1],
    )!;
    const cam = new PerspectiveCamera(30, aspect, 0.3, 900);
    const rig = new CameraRig(cam);
    const point = (p: readonly [number, number, number]) => {
      const { x, y, z } = new Vector3(...p).project(cam);
      expect(Math.abs(z)).toBeLessThan(1);
      expect(Math.max(Math.abs(x), Math.abs(y)), "seed " + seed).toBeLessThan(0.98);
    };
    for (let time = zero - 0.4; time < script.revealAt + 0.8; time += 1 / 30) {
      rig.update({ script, time, replaying: false }, "auto", 1 / 30);
      cam.updateMatrixWorld();
      point(sampleBall(script, time)!);
      if (time <= when(returnTick) + 0.3) {
        const { root, scale, pose } = sampleActor(runner, time);
        point(toWorld(root, scale, pose.handL));
      }
      if (!miss && time >= script.revealAt) {
        const [x, z] = sampleActor(umpire, time).root.at;
        point([x, 1.5, z]);
      }
    }
  }
});

it("closes the half only after the tag on the third out", () => {
  const event = attempt(2077, 2);
  expect(event.endsHalf).toBe(true);
  const { script, when } = measure(event);
  expect(script.revealAt).toBeGreaterThan(when(event.pickoff.tagTick!));
  expect(script.cues.filter((c) => c.kind === "reveal")).toEqual([
    { t: script.revealAt, kind: "reveal" },
  ]);
});

it("keeps the same return clock in every TV pace and from a fixed seat", () => {
  const event = attempt(13);
  const { script, release } = measure(event);
  for (const pacing of ["realistic", "brisk", "fast"] as const) {
    const view = buildPlayScript(event, { stage: null, pacing, fromStands: true });
    const clip = view.actors
      .find((a) => a.role === "runner_1")!
      .segments.find((s) => s.returnDive)!;
    const at = view.cues.find((c) => c.kind === "booth" && c.beat === "contact")!.t;
    expect(clip.t0 + clip.returnDive!.fall - at).toBeCloseTo(
      (event.pickoff.returnTick - event.pickoff.releaseTick) / TICKS,
      7,
    );
    expect(view.revealAt - at).toBeCloseTo(script.revealAt - release, 7);
    expect(view.ball.filter((s) => s.kind === "flight")[0].t0).toBeCloseTo(at, 7);
  }
});

it("follows the scoring runner when an awarded base ends the game", () => {
  const award = attempt(3716);
  expect(award.moves).toContainEqual({ playerId: "A9", from: 2, to: "home" });
  const { script } = measure({ ...award, endsGame: true });
  expect(
    script.shots.some(
      (s) => s.kind === "gathering" && s.subject === "runner_3" && s.t > script.revealAt,
    ),
  ).toBe(true);
  expect(script.shots.some((s) => s.kind === "gathering" && s.subject === "batter")).toBe(false);
});

/** The first game with two throws over in a row, before the same pitch. */
const twoInARow = () => {
  for (let seed = 1; seed <= 40; seed++) {
    const game = startEngineGame(seed);
    let last: ReturnType<typeof attempt> | null = null;
    while (!game.view().gameOver) {
      game.pitch();
      const event = game.events().at(-1)!;
      if (event.kind !== "pickoff") last = null;
      else if (last && event.seq === last.seq + 1) return [last, event];
      else last = event;
    }
  }
  throw Error("No game with two throws over in a row");
};

it("replays the right throw at the same count and clears a skipped one", () => {
  const [first, second] = twoInARow();
  expect(second.before.pitchKey).toBe(first.before.pitchKey);
  expect(second.seq).toBe(first.seq + 1);
  const director = new Director("realistic");
  for (const event of [first, second]) {
    director.enqueue([event]);
    director.skip();
    expect(director.snapshot().canReplay).toBe(true);
    director.startReplay();
    expect(director.frame()?.script.event).toBe(event);
    director.endReplay();
  }
  const skipped = new Director("realistic");
  skipped.enqueue([first]);
  skipped.skip();
  expect(skipped.snapshot().canReplay).toBe(true);
  skipped.setPacing("instant");
  skipped.enqueue([second]);
  expect(skipped.snapshot().canReplay).toBe(false);
  expect(skipped.snapshot().revealedSeq).toBe(second.seq);
});

const hipsAt = (actor: ActorTrack, time: number) => {
  const { root, scale, pose } = sampleActor(actor, time);
  return new Vector3(...toWorld(root, scale, pose.pelvis));
};

// Both players can fit in the frame while one completely masks the other.
it.each([390 / 844, 16 / 9])("shows the standing tag at third side-on at aspect %f", (aspect) => {
  const event = attempt(449);
  const { script, zero, when } = measure(event);
  const tag = when(event.pickoff.tagTick!);
  const cam = new PerspectiveCamera(30, aspect, 0.3, 900);
  const rig = new CameraRig(cam);
  const runner = script.actors.find((a) => a.role === "runner_3")!;
  const fielder = script.actors.find((a) => a.playerId === event.pickoff.receiver)!;
  // Warm up the live camera. Sample from one frame before the sweep through the next 100 ms.
  for (let frame = -Math.ceil((tag - zero + 0.4) * 30); frame <= 3; frame++) {
    const time = tag + frame / 30;
    rig.update({ script, time, replaying: false }, "auto", 1 / 30);
    cam.updateMatrixWorld();
    if (frame < -1) continue;
    // Space for both torsos in camera space, independent of zoom.
    const x = (actor: ActorTrack) => hipsAt(actor, time).applyMatrix4(cam.matrixWorldInverse).x;
    expect(Math.abs(x(fielder) - x(runner))).toBeGreaterThan(0.65);
    const { root, scale, pose } = sampleActor(fielder, time);
    const head = new Vector3(...toWorld(root, scale, jointsOf(pose).head)).applyMatrix4(
      cam.matrixWorldInverse,
    );
    const glove = new Vector3(...handPoint(fielder, time, "glove")).applyMatrix4(
      cam.matrixWorldInverse,
    );
    if (frame === 0) {
      // In this angle the runner's near thigh used to hide the entire glove.
      const r = sampleActor(runner, time);
      const j = jointsOf(r.pose);
      const near = [j.thigh_l, j.thigh_r].map(
        (point) =>
          new Vector3(...toWorld(r.root, r.scale, point)).applyMatrix4(cam.matrixWorldInverse).z,
      );
      expect(glove.z).toBeGreaterThan(Math.max(...near));
    }
    // A crouching fielder's head can cover the sweep even when the hips are clear.
    expect(Math.abs(head.x - glove.x)).toBeGreaterThan(0.18);
  }
});

it.each([13, 29, 2077])("gives the diving runner room to stand after the tag, seed %i", (seed) => {
  const event = attempt(seed);
  const { script, when } = measure(event);
  const runner = script.actors.find((a) => a.role === "runner_" + event.pickoff.base)!;
  const fielder = script.actors.find((a) => a.playerId === event.pickoff.receiver)!;
  const tag = when(event.pickoff.tagTick!);
  const sweep = fielder.segments.find((s) => s.motion === "field_tag")!;
  const step = fielder.segments.find((s) => s.motion === "field_shuffle" && s.t0 >= tag)!;
  expect(step.t0).toBeGreaterThanOrEqual(sweep.t1);
  const up = runner.segments.find((s) => s.returnDive)!.t1;
  for (let time = up - 0.38; time <= up + 0.12; time += 1 / 30) {
    const gap = hipsAt(fielder, time).sub(hipsAt(runner, time));
    expect(Math.hypot(gap.x, gap.z)).toBeGreaterThan(0.95);
  }
});
