import { BAG_HALF, BAG_HEIGHT, bagInset, distance, FIRST } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { edgeOf } from "./inPlay";
import { TICKS } from "./recordedBall";
import { pitchAt, playback } from "./recordedDoubles.testHelper";

// The same solved sole and bag-top tolerance as the close races in firstBaseRace.
const soleOnFirst = (actor: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(actor, t);
  const { foot_l, foot_r } = jointsOf(pose);
  const feet = { ...pose, footL: foot_l, footR: foot_r };
  return (["l", "r"] as const).some((side) => {
    const [x, y, z] = toWorld(root, scale, solePoint(feet, side));
    const edge = Math.abs(x - FIRST[0] - bagInset(1)) + Math.abs(z - FIRST[1]);
    return edge < BAG_HALF * Math.SQRT2 && Math.abs(y - BAG_HEIGHT) < 0.01;
  });
};

it("lets the diving first baseman get up before carrying the ball to first", async () => {
  const event = await pitchAt(8, 32);
  const [pickup, play] = event.recorded!.steps;
  if (pickup.type !== "fielded" || !pickup.skid || play.type !== "out" || !play.out.call)
    throw Error("Missing unassisted force");
  expect(pickup.skid).toMatchObject({ kind: "dive", knees: 70, stand: 102 });
  expect(play.out).toMatchObject({ at: 1, credit: [pickup.by], tick: 184 });
  const script = buildPlayScript(event, playback());
  const actor = script.actors.find((a) => a.playerId === pickup.by)!;
  const tickAt = (tick: number) => contactOf(script) + tick / TICKS;
  const knees = tickAt(pickup.skid.knees);
  const up = tickAt(pickup.skid.stand);
  const force = tickAt(play.out.call.contactTick);
  const dive = actor.segments.find((s) => s.motion === "field_dive")!;
  const hips = (t: number) => {
    const { root, scale, pose } = sampleActor(actor, t);
    return toWorld(root, scale, pose.pelvis)[1];
  };
  const { root } = sampleActor(actor, force);
  expect(dive.t1).toBeCloseTo(up, 7);
  expect(hips(knees)).toBeLessThan(0.5);
  expect(hips(up)).toBeGreaterThan(0.8);

  // Inspect the solved body. The motion origin changes at the handover to
  // the run, so measuring that point would report a jump even on a smooth exit.
  let rise = 0;
  let lowestKnee = Infinity;
  const pickupTime = tickAt(pickup.tick);
  let previous = hips(pickupTime);
  for (let frame = 1; pickupTime + frame / 60 < force; frame++) {
    const t = pickupTime + frame / 60;
    const { root, scale, pose } = sampleActor(actor, t);
    const b = jointsOf(pose);
    for (const knee of [b.calf_l, b.calf_r])
      lowestKnee = Math.min(lowestKnee, toWorld(root, scale, knee)[1]);
    const height = toWorld(root, scale, pose.pelvis)[1];
    rise = Math.max(rise, height - previous);
    previous = height;
  }
  // The cut to the usual gather used to lift the hips 94 mm in one frame.
  expect(rise).toBeLessThan(0.035);
  expect(lowestKnee).toBeGreaterThanOrEqual(0);
  expect(distance(root.at, edgeOf(0))).toBeLessThan(0.01);
  expect(soleOnFirst(actor, force)).toBe(true);
});
