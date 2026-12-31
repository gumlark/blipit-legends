import { distance } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { ballPoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { handPoint, sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";
import { pitchAt, playback } from "./recordedDoubles.testHelper";

it("keeps the solved sliding glove on a deflection and shows it carom away", async () => {
  const event = await pitchAt(15, 14);
  const miss = event.recorded!.steps.find((s) => s.type === "misplayed");
  if (!miss?.deflection || miss.touchTick === undefined) throw Error("No recorded ricochet");
  expect(miss.skid?.kind).toBe("slide");
  expect(event.result).toBe("single");
  const script = buildPlayScript(event, playback());
  const contact = contactOf(script);
  const actor = script.actors.find((a) => a.playerId === miss.by)!;
  const t = contact + miss.touchTick / TICKS;
  const { pose, root, scale } = sampleActor(actor, t);
  const joints = jointsOf(pose);
  const pocket = toWorld(
    root,
    scale,
    ballPoint({ ...pose, handL: joints.hand_l, handR: joints.hand_r }, "glove", actor.throws),
  );
  const gap = (time: number) =>
    Math.hypot(...sampleBall(script, time)!.map((v, i) => v - pocket[i]));
  expect(gap(t + 0.1)).toBeGreaterThan(0.5);
  expect(gap(t)).toBeLessThan(0.01);
  expect(gap(t - 0.1)).toBeGreaterThan(0.5);
}, 45000);

it("carries just one slide through the high attempt and the dropped ball", async () => {
  const event = await pitchAt(37, 4);
  const spill = event.recorded!.steps.find((s) => s.type === "misplayed");
  if (spill?.touchTick === undefined || spill.skid?.kind !== "slide")
    throw Error("Expected a sliding deflection");
  const script = buildPlayScript(event, playback());
  const t = contactOf(script) + spill.touchTick / TICKS;
  const actor = script.actors.find((a) => a.playerId === spill.by)!;
  const pelvis = (when: number) => {
    const { root, scale, pose } = sampleActor(actor, when);
    const [x, , z] = toWorld(root, scale, pose.pelvis);
    return [x, z] as const;
  };
  const speed = (i: number) => distance(pelvis(t + i / 10), pelvis(t + (i + 1) / 10)) * 10;
  // A 20 ms contact interval can contain a start or end of the step.
  // Compare 100 ms windows to distinguish stride variation from another push.
  expect(speed(-1)).toBeGreaterThan(5);
  for (let i = -3; i <= 6; i++) expect(speed(i + 1)).toBeLessThan(speed(i) + 0.65);
  expect(speed(6)).toBeLessThan(speed(0) * 0.6);
  expect(
    Math.hypot(...handPoint(actor, t, "glove").map((v, i) => v - sampleBall(script, t)![i])),
  ).toBeLessThan(0.01);
  // Brake before the pocket reaches the ball, then turn low to pick up
  // the drop. Standing between clips made the gather look like a new play.
  expect(speed(0)).toBeLessThan(speed(-4) * 0.8);
  const pickup = event.recorded!.steps.find((s) => s.type === "fielded");
  if (!pickup || pickup.by !== spill.by) throw Error("Expected a second chance");
  const at = t + (pickup.tick - spill.touchTick) / TICKS;
  for (let frame = 0; frame <= TICKS; frame++) {
    const { root, scale, pose } = sampleActor(actor, at - frame / TICKS);
    expect(toWorld(root, scale, pose.pelvis)[1]).toBeLessThan(0.7);
  }
  expect(
    Math.hypot(...handPoint(actor, at, "glove").map((v, i) => v - sampleBall(script, at)![i])),
  ).toBeLessThan(0.01);
}, 45000);

it.each([
  [3, 18, "P", 3.82],
  [18, 121, "P", 4.08],
  [5, 44, "SS", 1.88],
  [4, 42, "1B", 0.4],
  // Preserve the original tag up the first-base line and the slide
  // before a throw to third. Their pursuit changed with leg drive.
  [37, 81, "P", 4.08],
  [17, 241, "1B", 0.4],
] as const)(
  "keeps the rendered pursuit continuous in %i/%i for %s",
  async (seed, pitch, role, when) => {
    const event = await pitchAt(seed, pitch);
    const script = buildPlayScript(event, playback());
    const zero = contactOf(script);
    const actor = script.actors.find((a) => a.role === role)!;
    expect(
      actor.segments.some(
        (s) =>
          s.motion ===
          (role === "P" ? "field_catch_run" : role === "SS" ? "field_catch_high" : "field_slide"),
      ),
    ).toBe(true);
    const hips = (t: number) => {
      const { root, scale, pose } = sampleActor(actor, t);
      const [x, , z] = toWorld(root, scale, pose.pelvis);
      return [x, z] as const;
    };
    // Compare adjoining 80 ms intervals at several frame offsets. A key
    // discontinuity can otherwise fall on the boundary of two samples.
    const dt = 4 / TICKS;
    const speed = (t: number) => distance(hips(t - dt), hips(t)) / dt;
    for (let frame = -12; frame <= 12; frame++) {
      const at = zero + when + frame / 60;
      const pace = speed(at);
      expect(pace).toBeLessThan(12);
      expect(pace - speed(at - dt)).toBeLessThan(4);
    }
  },
  45000,
);
