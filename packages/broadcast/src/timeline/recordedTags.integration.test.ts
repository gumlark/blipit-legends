import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { ballPoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { gotAwayOf } from "./gotAway";
import { TICKS } from "./recordedBall";
import { moment, pitchAt, playback } from "./recordedDoubles.testHelper";

it.each([
  { seed: 90, pitch: 47, bag: 4, out: false, kind: "hook", way: 1 },
  { seed: 20, pitch: 55, bag: 4, out: true, kind: "feet", way: 1 },
  { seed: 23, pitch: 60, bag: 2, out: true, kind: "feet", way: 1 },
  { seed: 6, pitch: 67, bag: 3, out: true, kind: "hook", way: 1 },
  { seed: 67, pitch: 40, bag: 3, out: true, kind: "hook", way: 1 },
  { seed: 49, pitch: 49, bag: 2, out: true, kind: "head", way: -1 },
])(
  "plants for the recorded sweep without snapping back to a second tag ($seed, pitch $pitch)",
  async ({ seed, pitch, bag, out, kind, way }) => {
    const event = await pitchAt(seed, pitch);
    const { steps, track } = event.recorded!;
    const call = track!.calls?.find((c) => c.kind === "tag" && c.bag === bag);
    if (!call?.tagPoint) throw Error("Expected a recorded tag");
    expect(call.out).toBe(out);
    expect(track!.slides?.find((s) => s.runner === call.runner && s.bag === bag)).toMatchObject({
      kind,
      way,
    });
    const catchStep = steps.findLast((s) => s.type === "fielded" && s.by === call.by);
    if (catchStep?.type !== "fielded") throw Error("Expected the throw to be caught");
    const script = buildPlayScript(event, playback());
    // A low pitch can bounce before it glances off the mitt (6/67).
    // Its play starts at the catcher, while a hit starts at the bat.
    const away = gotAwayOf(event);
    const zero = away
      ? moment(
          script.actors
            .find((a) => a.role === "C")!
            .segments.find((s) => s.motion === "catcher_receive")!,
          "catch",
        )
      : contactOf(script);
    const caught = zero + catchStep.tick / TICKS;
    const touch = zero + call.contactTick / TICKS;
    const actor = script.actors.find((a) => a.playerId === call.by)!;
    const runner = script.actors.find((a) => a.playerId === call.runner)!;
    const [x, y, z] = call.tagPoint;
    const target: Vec3 = [x, y, z];
    const tag = actor.segments.find((s) => s.motion === "field_tag")!;
    expect(moment(tag, "catch")).toBeCloseTo(caught, 6);
    const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const solved = (t: number) => {
      const { pose, root, scale } = sampleActor(actor, t);
      const joints = jointsOf(pose);
      const pocket = ballPoint(
        { ...pose, handL: joints.hand_l, handR: joints.hand_r },
        "glove",
        actor.throws,
      );
      return { glove: toWorld(root, scale, pocket), hips: toWorld(root, scale, pose.pelvis) };
    };
    expect(gap(solved(caught).glove, sampleBall(script, caught)!)).toBeLessThan(0.001);
    expect(gap(solved(touch).glove, target)).toBeLessThan(0.001);
    let last = solved(caught);
    for (let t = caught + 0.01; t < touch + 0.14; t += 0.01) {
      const now = solved(t);
      expect(gap(now.glove, sampleBall(script, t)!)).toBeLessThan(0.001);
      expect(gap(now.glove, last.glove)).toBeLessThan(0.11);
      expect(gap(now.hips, last.hips)).toBeLessThan(0.07);
      if (t >= touch && t < touch + 0.1) {
        expect(gap(now.glove, target)).toBeLessThan(0.25);
        const { root, scale, pose } = sampleActor(runner, t);
        expect(gap(now.hips, toWorld(root, scale, pose.pelvis))).toBeGreaterThan(0.5);
      }
      last = now;
    }
    expect(gap(solved(touch).glove, target)).toBeLessThan(0.001);
  },
  45000,
);
