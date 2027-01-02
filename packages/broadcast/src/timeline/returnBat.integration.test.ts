import { contactOf } from "@blipit/scene3d/timeline/contact";
import { handPoint, sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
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
  expect(sampleActor(hitter, zero).hasBat).toBe(true);
  for (const tick of [33, 210, 376, 470, 485, 492])
    expect(sampleActor(hitter, zero + tick / TICKS).hasBat).toBe(false);
  expect(
    script.cues.filter((cue) => cue.kind === "sound" && cue.sound === "bat_drop"),
  ).toHaveLength(1);
});
