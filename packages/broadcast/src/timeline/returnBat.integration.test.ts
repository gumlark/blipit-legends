import { palmPoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import {
  handPoint,
  sampleActor,
  sampleBall,
  sampleRoot,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { recordedOnCurrentBases } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";

it("drops the bat once on the way out even when tagged diving back to second", async () => {
  const [event] = await recordedOnCurrentBases("return-to-second");
  if (event.kind !== "pitch" || !event.recorded?.track) throw Error("Missing tracked pitch");
  const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
  const hitter = script.actors.find((a) => a.role === "batter")!;
  const zero = contactOf(script);
  const steps = event.recorded.steps.flatMap((s) =>
    s.type === "touched" && s.runner === hitter.playerId ? [[s.bag, s.tick]] : [],
  );
  expect(steps).toEqual([
    [1, 210],
    [2, 376],
  ]);
  const tag = event.recorded.track.calls?.find(
    (call) => call.kind === "tag" && call.runner === hitter.playerId,
  );
  expect(tag).toMatchObject({ bag: 2, out: true, contactTick: 491.85267005488276 });
  const fielder = script.actors.find((a) => a.playerId === tag!.by)!;
  const at = zero + tag!.contactTick / TICKS;
  for (const point of [sampleBall(script, at), handPoint(fielder, at, "glove")]) {
    tag!.tagPoint!.forEach((value, i) => expect(point![i]).toBeCloseTo(value, 4));
  }
  // The fitter uses the hand pose. Changing equipment during that step moves
  // the entire runner even when the tag and path times stay unchanged.
  const carried = {
    ...hitter,
    equipment: { ...hitter.equipment, batUntil: Infinity },
    segments: hitter.segments.map((s) => ({ ...s, keepReturnArm: undefined })),
  };
  for (const tick of [478.9, 479, 485, 490, tag!.contactTick, 492, 495.6, 495.7]) {
    const t = zero + tick / TICKS;
    const now = sampleActor(hitter, t);
    const before = sampleActor(carried, t);
    expect(now.pose.batDir).toBeNull();
    for (const side of ["l", "r"] as const) {
      const point = toWorld(now.root, now.scale, palmPoint(now.pose, side));
      const expected = toWorld(before.root, before.scale, palmPoint(before.pose, side));
      point.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 5));
    }
    expect(now.pose.pelvis).toEqual(before.pose.pelvis);
  }
  const frame = sampleActor(hitter, at);
  const palm = toWorld(frame.root, frame.scale, palmPoint(frame.pose, "l"));
  expect(palm[0]).toBeCloseTo(-0.99, 2);
  expect(palm[2]).toBeCloseTo(-37.789, 2);
  expect(hitter.equipment.batUntil).toBeCloseTo(zero + 0.65);
  expect(sampleActor(hitter, hitter.equipment.batUntil! - 0.001).hasBat).toBe(true);
  const [x, z] = sampleRoot(hitter, at).at;
  expect(x).toBeCloseTo(-2.772, 2);
  expect(z).toBeCloseTo(-35.498, 2);
  expect(sampleActor(hitter, zero).hasBat).toBe(true);
  for (const tick of [33, 210, 376, 470, 485, 492])
    expect(sampleActor(hitter, zero + tick / TICKS).hasBat).toBe(false);
  expect(
    script.cues.filter((cue) => cue.kind === "sound" && cue.sound === "bat_drop"),
  ).toHaveLength(1);
});

it("keeps the mirrored return empty-handed and schedules only one release", async () => {
  const [event] = await recordedOnCurrentBases("return-to-second");
  if (event.kind !== "pitch") throw Error("Missing pitch");

  const before = {
    ...event.before,
    handednessByTeam: [
      { ...event.before.handednessByTeam?.[0], [event.batterId]: "L" },
      event.before.handednessByTeam?.[1] ?? {},
    ] as typeof event.before.handednessByTeam,
  };
  const script = buildPlayScript({ ...event, before }, { stage: null, pacing: "realistic" });
  const hitter = script.actors.find((a) => a.role === "batter")!;
  const slide = hitter.segments.find((s) => s.motion === "slide_head")!;
  expect(slide.params.side).toBe("L");
  expect(slide.keepReturnArm).toBe(true);
  expect(script.cues.filter((c) => c.kind === "sound" && c.sound === "bat_drop")).toHaveLength(1);
  const frame = sampleActor(hitter, contactOf(script) + 492 / TICKS);
  expect(frame.hasBat).toBe(false);
  expect(frame.pose.batDir).toBeNull();
});
