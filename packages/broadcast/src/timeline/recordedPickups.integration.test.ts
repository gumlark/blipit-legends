import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { ballPoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import {
  HAND_CHANGE,
  handPoint,
  sampleActor,
  sampleBall,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";
import { pitchAt, playback } from "./recordedDoubles.testHelper";

it("centres the exchange while the outfielder's hands are together", async () => {
  const event = await pitchAt(20, 55);
  const script = buildPlayScript(event, playback());
  const fielder = script.actors.find((a) => a.role === "CF")!;
  const segment = script.ball.find(
    (b) => b.kind === "held" && b.by === "CF" && b.hand === "throwing",
  )!;
  const t = segment.t0 + HAND_CHANGE / 2;
  const gap = (time: number) => {
    const a = handPoint(fielder, time, "glove");
    const b = handPoint(fielder, time, "throwing");
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  };
  expect(gap(t)).toBeLessThan(0.1);
  expect(gap(t)).toBeLessThan(gap(t + HAND_CHANGE));
  expect(gap(t)).toBeLessThan(gap(t - HAND_CHANGE));
  expect(sampleBall(script, t + HAND_CHANGE)).toEqual(
    handPoint(fielder, t + HAND_CHANGE, "throwing"),
  );
});

// The logical hand target can be metres beyond the arm. Use the solved
// joints the mesh draws, for a catcher, a backup and an errant throw.
it.each([
  { seed: 40, pitch: 4, role: "C" },
  { seed: 66, pitch: 56, role: "2B" },
  { seed: 22, pitch: 31, role: "1B" },
])(
  "$role closes the glove on the recorded loose ball ($seed, pitch $pitch)",
  async ({ seed, pitch, role }) => {
    const event = await pitchAt(seed, pitch);
    const steps = event.recorded!.steps;
    const miss = steps.find((s) => s.type === "misplayed");
    const pickup = steps.findLast((s) => s.type === "fielded");
    // On a relay the second throw can get away from the receiver.
    const pass = steps.findLast((s) => s.type === "threw" && miss && s.tick <= miss.tick);
    if (!miss || !pickup || pass?.type !== "threw" || !pass.path)
      throw Error("Missing loose throw");
    const path = miss.deflection ?? pass.path;
    const [, x, , z] = path.points.at(-1)!;
    const script = buildPlayScript(event, playback());
    const contact = contactOf(script);
    const recover = contact + pickup.tick / TICKS;
    const receiver = script.actors.find((a) => a.playerId === pickup.by)!;
    expect(receiver.role).toBe(role);
    expect(
      script.ball.some(
        (s) => s.kind === "held" && s.t1 > contact + miss.tick / TICKS && s.t0 < recover,
      ),
    ).toBe(false);
    const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const pocket = (at: number) => {
      const { pose, root, scale } = sampleActor(receiver, at);
      const joints = jointsOf(pose);
      const actual = ballPoint(
        { ...pose, handL: joints.hand_l, handR: joints.hand_r },
        "glove",
        receiver.throws,
      );
      return toWorld(root, scale, actual);
    };
    // These throws roll to rest before the pickup. The glove has to get
    // there, with the ball staying put until it is actually gathered.
    expect(path.startTick + path.points.at(-1)![0]).toBeLessThanOrEqual(pickup.tick);
    expect(gap(pocket(recover - 0.1), sampleBall(script, recover - 0.1)!)).toBeGreaterThan(0.08);
    expect(gap(sampleBall(script, recover - 0.001)!, [x, BALL_RADIUS, z])).toBeLessThan(0.001);
    expect(gap(pocket(recover), [x, BALL_RADIUS, z])).toBeLessThan(0.001);
    for (let frame = -20; frame <= 40; frame++) {
      const t = recover + frame / 100;
      const glove = pocket(t);
      const ball = sampleBall(script, t)!;
      expect(gap(glove, handPoint(receiver, t, "glove"))).toBeLessThan(0.001);
      if (frame >= 0) expect(gap(ball, glove)).toBeLessThan(0.001);
      // Through the scoop, neither a jump from the turf nor a quick
      // stretch of the wrist may bridge the gap. The arm lifts after it.
      if (Math.abs(frame) <= 10) {
        expect(gap(ball, sampleBall(script, t - 0.01)!)).toBeLessThan(0.03);
        expect(gap(glove, pocket(t - 0.01))).toBeLessThan(0.03);
      }
    }
  },
  45000,
);
