import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { getMotionInfo, jointsOf } from "@blipit/scene3d/motion";
import { ballPoint } from "@blipit/scene3d/motion/reach";
import { handPoint, sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";

it("shows the sliding fielder losing the ball on landing before recording a clean pickup", async () => {
  const event = (await recordedGame(37, 4)).findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Missing recorded slide");
  const { steps } = event.recorded;
  const lost = steps.find((s) => s.type === "misplayed");
  const pickup = steps.find((s) => s.type === "fielded");
  if (!lost?.deflection || lost.touchTick === undefined || !pickup)
    throw Error("Missing landing drop");
  expect(lost).toMatchObject({ effort: "dive", how: "drop", skid: { kind: "slide" } });
  expect(lost.touchTick).toBeLessThan(lost.tick);
  expect(lost.deflection.startTick).toBe(lost.tick);
  expect(pickup).toMatchObject({ by: lost.by, inAir: false });
  expect(steps.some((s) => s.type === "out")).toBe(false);
  expect(event).toMatchObject({ result: "single", outs: 0 });

  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement,
  });
  const fielder = script.actors.find((a) => a.playerId === lost.by)!;
  const contact = script.ball.find((s) => s.kind === "flight")!.t1;
  const touch = contact + lost.touchTick / TICKS;
  const landing = contact + lost.tick / TICKS;
  expect(fielder.movement).toBe(currentMovement());
  const plain = { ...fielder, spills: undefined };
  const look = (time: number) => sampleActor(fielder, time).pose.headRot;
  expect(look(landing + 0.08)).toEqual(sampleActor(plain, landing + 0.08).pose.headRot);
  const looking = landing + 0.54;
  const after = look(looking);
  expect(after).not.toEqual(sampleActor(plain, looking).pose.headRot);
  // Removing unseen positions must not change the direction of the gaze.
  const truncated = {
    ...fielder,
    spills: fielder.spills?.map((samples) => samples.filter((point) => point.t <= looking)),
  };
  expect(sampleActor(truncated, looking).pose.headRot).toEqual(after);
  expect(look(landing + 0.08)).toEqual(sampleActor(plain, landing + 0.08).pose.headRot);
  expect(look(looking)).toEqual(after);
  // A neck goes no further than this. Heads were thrown back, up to the sky.
  for (let t = landing; t < landing + 1.5; t += 0.02) {
    const free = sampleActor(plain, t).pose.headRot;
    [0.95, 0.65].forEach((most, i) =>
      expect(Math.abs(look(t)[i])).toBeLessThanOrEqual(Math.max(most, Math.abs(free[i])) + 1e-9),
    );
  }
  const bounce = landing + lost.deflection.lands / TICKS;
  const recover = contact + pickup.tick / TICKS;
  // During the pivot to collect the loose ball, the root changes from the
  // slide's takeoff point to its exit. The body must stay in the same place.
  const hips = (t: number) => {
    const { pose, root, scale } = sampleActor(fielder, t);
    return toWorld(root, scale, pose.pelvis);
  };
  // Straddle the exact handoff as well. Sampling either side of a root
  // change must not count the slide once in the pose and again on the path.
  const pivot = fielder.segments.find((s) => s.motion === "field_ground" && s.t0 > landing)!.t0;
  const before = hips(pivot - 1e-6);
  expect(Math.hypot(...hips(pivot).map((v, i) => v - before[i]))).toBeLessThan(0.002);
  for (let t = landing; t < recover; t += 0.01) {
    const [x, , z] = hips(t);
    const [nextX, , nextZ] = hips(t + 0.01);
    expect(Math.hypot(x - nextX, z - nextZ)).toBeLessThan(0.14);
  }
  // A held-ball target is not proof that the mesh can reach it.
  for (const t of [touch, landing, recover]) {
    const { pose, root, scale } = sampleActor(fielder, t);
    const joints = jointsOf(pose);
    const actual = toWorld(
      root,
      scale,
      ballPoint({ ...pose, handL: joints.hand_l, handR: joints.hand_r }, "glove", fielder.throws),
    );
    const ball = sampleBall(script, t)!;
    expect(Math.hypot(...ball.map((v, i) => v - actual[i]))).toBeLessThan(0.01);
  }
  const segment = (t: number) => script.ball.find((s) => s.t0 <= t && t < s.t1);
  expect(segment(touch - 0.001)?.kind).toBe("flight");
  // Seeking backwards through the drop should show the ball in the glove
  // for just the short interval between contact and landing.
  for (const t of [landing - 0.001, (touch + landing) / 2, touch + 0.001]) {
    expect(segment(t)).toMatchObject({ kind: "held", by: fielder.role, hand: "glove" });
    expect(sampleBall(script, t)).toEqual(handPoint(fielder, t, "glove"));
  }
  expect(
    script.ball.some((s) => s.kind === "held" && s.t1 > landing + 1e-6 && s.t0 < recover - 1e-6),
  ).toBe(false);
  expect(sampleBall(script, (landing + bounce) / 2)![1]).toBeGreaterThan(BALL_RADIUS);
  expect(sampleBall(script, bounce)![1]).toBeCloseTo(BALL_RADIUS, 3);
  expect(sampleBall(script, recover - 0.001)![1]).toBeCloseTo(BALL_RADIUS, 3);
  expect(segment(recover + 0.001)).toMatchObject({ kind: "held", by: fielder.role, hand: "glove" });
}, 45000);

it("waits for the teammate to control a tipped fly before signaling the out", async () => {
  const event = (await recordedGame(37, 4)).findLast((e) => e.kind === "pitch");
  if (!event?.recorded?.track) throw Error("Missing pitch");
  const record = event.recorded;
  const first = record.steps.find((s) => s.type === "misplayed");
  if (!first?.deflection || first.touchTick === undefined) throw Error("No deflection");
  // Same approach, but send the ball up to the covering centre fielder.
  const tip = first.touchTick;
  const caught = tip + 60;
  const by = "H7";
  const script = buildPlayScript(
    {
      ...event,
      outs: 1,
      result: "fly_out",
      moves: [{ from: "batter", to: "out", playerId: event.batterId }],
      recorded: {
        ...record,
        steps: [
          {
            ...first,
            tick: tip,
            deflection: {
              startTick: tip,
              lands: 66,
              leaves: null,
              points: [
                [0, 6.19, 1.22, -57.11],
                [30, 6.94, 2.83, -60.25],
                [60, 7.7, 0.85, -63.4],
                [66, 7.85, 0, -64],
              ],
            },
          },
          {
            type: "fielded",
            n: first.n + 1,
            pitchNo: first.pitchNo,
            by,
            effort: "running",
            inAir: true,
            tick: caught,
          },
          {
            type: "out",
            n: first.n + 2,
            pitchNo: first.pitchNo,
            out: { id: event.batterId, how: "caught", at: null, credit: [by], tick: caught },
          },
        ],
      },
    },
    { stage: null, pacing: "realistic" },
  );
  const zero = script.ball.find((s) => s.kind === "flight")!.t1;
  const catchAt = zero + caught / TICKS;
  expect(script.ball.find((s) => s.kind === "held" && s.t0 > zero)).toMatchObject({
    by: "CF",
    t0: catchAt,
  });
  expect(script.revealAt).toBeGreaterThanOrEqual(catchAt);
  const signal = script.actors
    .find((a) => a.role === "ump_second")!
    .segments.find((s) => s.motion === "umpire_out")!;
  expect(signal.t0 - signal.offset + getMotionInfo("umpire_out").markers.call!).toBeCloseTo(
    catchAt + 0.5,
    5,
  );
}, 45000);
