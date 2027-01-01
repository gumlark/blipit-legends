import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { ballPoint, solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { handPoint, sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";
import { pitchAt, playback } from "./recordedDoubles.testHelper";

it("gets to one knee without standing or moving back to the dive takeoff", async () => {
  const event = await pitchAt(8, 221);
  const steps = event.recorded!.steps;
  const grab = steps.find((s) => s.type === "fielded");
  const pass = steps.find((s) => s.type === "threw");
  if (grab?.touchTick === undefined || !pass?.fromKnees) throw Error("No kneeling throw");
  expect(grab.skid?.kind).toBe("dive");
  expect(event.result).toBe("ground_out");
  const script = buildPlayScript(event, playback());
  const contact = contactOf(script);
  const actor = script.actors.find((a) => a.playerId === pass.by)!;
  const touch = contact + grab.touchTick / TICKS;
  const frame = sampleActor(actor, touch);
  const joints = jointsOf(frame.pose);
  const pocket = toWorld(
    frame.root,
    frame.scale,
    ballPoint({ ...frame.pose, handL: joints.hand_l, handR: joints.hand_r }, "glove", actor.throws),
  );
  expect(Math.hypot(...sampleBall(script, touch)!.map((v, i) => v - pocket[i]))).toBeLessThan(0.01);
  const release = contact + pass.tick / TICKS;
  const pelvis = (t: number) => {
    const { pose, root, scale } = sampleActor(actor, t);
    return toWorld(root, scale, pose.pelvis);
  };
  for (let t = contact + grab.touchTick / TICKS; t < release; t += 0.01) {
    const [x, y, z] = pelvis(t);
    const [a, , b] = pelvis(t + 0.01);
    expect(y).toBeLessThan(0.57);
    expect(Math.hypot(x - a, z - b)).toBeLessThan(0.13);
  }
  expect(sampleBall(script, release)).toEqual(handPoint(actor, release, "throwing"));
}, 45000);

it.each([
  [5, 288, "slide"],
  [15, 25, "dive"],
  [8, 221, "dive"],
  [9, 112, "dive"],
  [4, 215, "dive"],
  [26, 56, "dive"],
] as const)(
  "supports the rise into a kneeling throw %i/%i",
  async (seed, pitch, skid) => {
    const event = await pitchAt(seed, pitch);
    const pass = event.recorded!.steps.find((s) => s.type === "threw");
    if (!pass?.fromKnees) throw Error("No kneeling throw");
    const grab = event.recorded!.steps.find((s) => s.type === "fielded");
    expect(grab?.skid?.kind).toBe(skid);
    const script = buildPlayScript(event, playback());
    const actor = script.actors.find((a) => a.playerId === pass.by)!;
    const release = contactOf(script) + pass.tick / TICKS;
    const front = actor.throws === "R" ? "l" : "r";
    const rear = front === "l" ? "r" : "l";
    const frames = Array.from({ length: 73 }, (_, i) => {
      const { root, scale, pose } = sampleActor(actor, release - 0.6 + i / 120);
      const joints = jointsOf(pose);
      const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
      const world = (p: Vec3) => toWorld(root, scale, p);
      return {
        lead: world(solePoint(feet, front)),
        trail: world(solePoint(feet, rear)),
        frontKnee: world(joints[`calf_${front}`]),
        knee: world(joints[`calf_${rear}`]),
        hip: world(pose.pelvis),
      };
    });
    const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // Two frames on a 24 fps broadcast. The rear cleat used to cover
    // almost a metre here and leave the seated fielder hanging in midair.
    const stride = 10;
    frames.forEach(({ lead, trail, knee, frontKnee, hip }, i) => {
      expect(Math.min(lead[1], trail[1])).toBeGreaterThan(-0.003);
      expect(Math.min(knee[1], frontKnee[1])).toBeGreaterThan(0.015);
      // A seated player braces with the lead sole. From a prone dive the
      // rear knee supports the roll until the cleat comes around.
      if (hip[1] > 0.19) expect(lead[1] < 0.02 || knee[1] < 0.11).toBe(true);
      if (i >= (skid === "slide" ? 10 : 17)) expect(lead[1]).toBeLessThan(0.01);
      if (i >= 36) {
        expect(knee[1]).toBeGreaterThan(0.065);
        expect(knee[1]).toBeLessThan(0.14);
        expect(trail[1]).toBeLessThan(0.01);
      }
      if (i > 0) {
        const last = frames[i - 1];
        expect(gap(trail, last.trail)).toBeLessThan(0.095);
        expect(gap(knee, last.knee)).toBeLessThan(0.095);
        expect(gap(frontKnee, last.frontKnee)).toBeLessThan(0.095);
      }
      if (i >= stride) {
        expect(gap(trail, frames[i - stride].trail)).toBeLessThan(skid === "slide" ? 0.7 : 0.85);
      }
    });
  },
  45000,
);
