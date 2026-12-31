import { distance, THIRD } from "@blipit/scene3d/field/geometry";
import { handPoint, sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { slidesWith } from "./baserunning";
import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";
import { moment, pitchAt, playback } from "./recordedDoubles.testHelper";

const recordedSteal = async () => {
  const event = (await recordedGame(38, 25)).findLast((e) => e.kind === "steal");
  if (event?.kind !== "steal" || !event.recorded?.track) throw Error("No recorded steal");
  return { event, steps: event.recorded.steps, track: event.recorded.track };
};

it("shows a retouch followed by the catch without inventing a tag on a steal", async () => {
  const { event, steps, track } = await recordedSteal();
  const slide = track.slides!.find((s) => s.bag === 2)!;
  const taken = steps.find((s) => s.type === "fielded")!;
  expect(track.calls?.some((c) => c.kind === "tag")).toBeFalsy();
  expect(slide.kind).toBe("head");
  expect(slide.contact).toBeLessThan(slide.lost!);
  expect(slide.lost).toBeLessThan(slide.retouch!);
  expect(slide.retouch).toBeLessThan(taken.tick);
  const script = buildPlayScript(event, playback());
  const runner = script.actors.find((a) => a.playerId === slide.runner)!;
  const segment = runner.segments.find((s) => s.motion === "slide_head")!;
  const zero = moment(segment, "touch") - slide.contact! / TICKS;
  const got = script.ball.find((s) => s.kind === "held" && s.by !== "C" && s.t0 > zero)!;
  expect(got.t0).toBeCloseTo(zero + taken.tick / TICKS, 5);
  const receiver = script.actors.find((a) => a.playerId === taken.by)!;
  expect(receiver.segments.some((s) => s.motion === "field_tag")).toBe(false);
  expect(sampleBall(script, got.t0 + 0.1)).toEqual(handPoint(receiver, got.t0 + 0.1, "glove"));
  expect(script.revealAt).toBeGreaterThan(got.t0);
  for (const [tick, x, z] of [...slide.points].reverse()) {
    if (tick < slide.contact!) break;
    const { pose, scale, root } = sampleActor(runner, zero + tick / TICKS);
    const hand = toWorld(root, scale, pose[slidesWith("slide_head", segment.params.side)]);
    expect(Math.hypot(hand[0] - x / 100, hand[2] - z / 100)).toBeLessThan(0.01);
  }
}, 45000);

it("keeps a recorded late tag on the runner even when called safe", async () => {
  const { event, steps, track } = await recordedSteal();
  const slide = track.slides!.find((s) => s.bag === 2)!;
  const taken = steps.find((s) => s.type === "fielded")!;
  const contactTick = taken.tick + 12.5;
  const [, x, z] = slide.points.at(-1)!;
  const tagPoint: [number, number, number] = [x / 100, 0.18, z / 100];
  const script = buildPlayScript(
    {
      ...event,
      recorded: {
        ...event.recorded!,
        track: {
          ...track,
          calls: [
            {
              runner: slide.runner,
              by: taken.by,
              bag: 2,
              kind: "tag",
              tagPoint,
              contactTick,
              arrivalTick: slide.retouch,
              out: false,
              correct: true,
              screened: false,
            },
          ],
        },
      },
    },
    playback(),
  );
  const zero = script.ball.find((s) => s.kind === "flight")!.t1;
  const receiver = script.actors.find((a) => a.playerId === taken.by)!;
  const t = zero + contactTick / TICKS;
  expect(receiver.segments.some((s) => s.motion === "field_tag")).toBe(true);
  expect(receiver.reaches.find((r) => r.t === t && r.hand === "glove")?.target).toEqual(tagPoint);
  expect(script.cues.filter((c) => c.kind === "umpire")).toEqual([
    expect.objectContaining({ call: "safe", t: script.revealAt }),
  ]);
  expect(script.revealAt).toBeGreaterThan(t);
}, 45000);

it("keeps an unfielded steal throw loose without a glove sound or tag", async () => {
  const { event, steps, track } = await recordedSteal();
  const pass = steps.find((s) => s.type === "threw");
  if (!pass?.path) throw Error("Missing throw path");
  const script = buildPlayScript(
    {
      ...event,
      recorded: { ...event.recorded!, track, steps: steps.filter((s) => s.type !== "fielded") },
    },
    playback(),
  );
  const release = script.ball.find((s) => s.kind === "flight")!.t1 + pass.tick / TICKS;
  expect(script.actors.some((a) => a.segments.some((s) => s.motion === "field_tag"))).toBe(false);
  expect(
    script.cues.some((c) => c.kind === "sound" && c.sound === "glove_catch" && c.t > release),
  ).toBe(false);
  expect(script.ball.some((s) => s.kind === "held" && s.t1 > release + 1e-6)).toBe(false);
  expect(script.ball.some((s) => s.kind === "flight" && s.t0 >= release - 1e-6)).toBe(true);
}, 45000);

it("slides over the inside corner of third, loses the bag and gets a foot back", async () => {
  // Preserve the original late throw and hook back to third.
  const e = await pitchAt(113, 112);
  const slide = e.recorded!.track!.slides!.find((s) => s.bag === 3)!;
  expect(slide.kind).toBe("hook");
  expect(slide.retouch!).toBeGreaterThan(slide.lost!);
  const script = buildPlayScript(e, playback());
  const runner = script.actors.find((a) => a.playerId === slide.runner)!;
  const first = runner.segments.find((s) => s.motion === "slide_hook")!;
  const zero = moment(first, "touch") - slide.contact! / TICKS;
  // The mesh sits entirely inside the foul line. Test the leading shoe
  // against its rotated square, using the corner on the base path.
  const gap = (tick: number) => {
    const { root, pose, scale } = sampleActor(runner, zero + tick / TICKS);
    const [x, , z] = toWorld(root, scale, pose[slidesWith("slide_hook", first.params.side)]);
    const centerX = THIRD[0] + 0.2286 * Math.SQRT2;
    return (Math.abs(x - centerX) + Math.abs(z - THIRD[1])) / Math.SQRT2 - 0.2286;
  };
  // The throw is late. The third baseman must leave the hook lane
  // clear instead of running straight through the slide to meet it.
  const covering = script.actors.find((a) => a.role === "3B")!;
  const hips = (who: typeof runner, t: number) => {
    const { pose, root, scale } = sampleActor(who, t);
    const [x, , z] = toWorld(root, scale, pose.pelvis);
    return [x, z] as const;
  };
  for (let t = zero + slide.contact! / TICKS; t < zero + slide.retouch! / TICKS; t += 0.01)
    expect(distance(hips(covering, t), hips(runner, t))).toBeGreaterThan(0.85);
  const reach = 0.055;
  expect(gap(Math.floor((slide.lost! + slide.retouch!) / 2))).toBeGreaterThan(reach);
  expect(gap(Math.ceil(slide.contact!))).toBeLessThan(reach + 0.008);
  expect(gap(Math.ceil(slide.retouch!))).toBeLessThan(reach + 0.008);
}, 45000);
