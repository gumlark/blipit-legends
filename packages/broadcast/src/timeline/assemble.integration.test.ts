import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { distance, onDeckSpot, RUBBER, yawToward } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { jointsOf } from "@blipit/scene3d/motion";
import { REFERENCE_HEIGHT } from "@blipit/scene3d/motion/physique";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import {
  sampleActor,
  sampleBall,
  sampleRoot,
  toWorld,
  turnBy,
} from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { recordedGame } from "@test/helpers/recordedGame";

import { assemble, jogIn } from "./assemble";
import { buildPlayScript } from "./buildScript";
import { deliver } from "./pitchSequence";
import { ScriptDraft } from "./scriptDraft";
import { stageAfter } from "./stage";

/** How close a way made of straight lines comes to the middle of the plate. */
const nearestToPlate = (way: GroundPoint[]): number =>
  Math.min(
    ...way.slice(1).flatMap((to, i) => {
      const [x, z] = way[i];
      return Array.from({ length: 101 }, (_, k) =>
        Math.hypot(x + ((to[0] - x) * k) / 100, z + ((to[1] - z) * k) / 100),
      );
    }),
  );

it.each([
  ["left", [-45, -70]],
  ["left center", [-25, -85]],
  ["center", [0, -95]],
  ["right center", [25, -85]],
  ["right", [45, -70]],
] as const)("a leadoff hitter coming in from %s goes round the plate", (_, spot) => {
  for (const team of [0, 1] as const) {
    const from: GroundPoint = [spot[0], spot[1]];
    const deck = onDeckSpot(team);
    const way = [from, ...jogIn(from, deck)];
    expect(way[way.length - 1]).toBe(deck);
    // The catcher, the umpire and both batter's boxes are within three metres of it.
    expect(nearestToPlate(way)).toBeGreaterThan(7);
  }
});

it("a catcher still walking back from a throw is home before he crouches", () => {
  const event = playGame(42).events.find(({ kind }) => kind === "pitch");
  if (event?.kind !== "pitch") throw new Error("No pitch");
  const draft = new ScriptDraft(event.before);
  const assembly = assemble(draft, event.before, { stage: null, pacing: "realistic" });
  const catcher = draft.get("C");
  const [home, back] = [catcher.where(0).at, assembly.ready - 0.3];
  catcher.go({ t0: 0.1, t1: back - 2, via: [[home[0], home[1] - 3]] });
  catcher.go({ t0: back - 2, t1: back, via: [home] });
  deliver(draft, event, { assembly, vary: cosmeticFor("catcher") });
  const crouch = catcher.track.segments.find(({ motion }) => motion === "catcher_crouch");
  expect(crouch!.t0).toBeGreaterThanOrEqual(back - 0.01);
});

/** Drift from each flat plant until lift-off, measured on the mound's actual slope. */
const plantedDrift = (pitcher: ActorTrack, until: number): number => {
  let worst = 0;
  for (const side of ["l", "r"] as const) {
    let plant: GroundPoint | undefined;
    for (let frame = 0; frame / 60 < until; frame++) {
      const { root, scale, pose } = sampleActor(pitcher, frame / 60);
      const [x, y, z] = toWorld(root, scale, solePoint(pose, side));
      const heel = side === "l" ? pose.footRotL[1] : pose.footRotR[1];
      if (y - groundHeight(x, z) < 0.004 && Math.abs(heel) < 0.21) {
        plant ??= [x, z];
        worst = Math.max(worst, distance(plant, [x, z]));
      } else plant = undefined;
    }
  }
  return worst;
};

it("turns before walking back up the mound and plants both feet before taking the sign", async () => {
  const [first, next] = (await recordedGame(42, 12)).filter((e) => e.kind === "pitch");
  const options = { pacing: "realistic" as const, movement: currentMovement };
  const stage = stageAfter(buildPlayScript(first, { ...options, stage: null }));
  const script = buildPlayScript(next, { ...options, stage });
  const pitcher = script.actors.find((a) => a.role === "P")!;
  const walk = pitcher.segments.find((s) => s.motion === "walk")!;
  const sign = pitcher.segments.find((s) => s.motion.startsWith("pitch_sign"))!;
  const origin = stage.players.find((p) => p.role === "P")!;
  expect(pitcher.movement).toBe(currentMovement());
  expect(distance(sampleRoot(pitcher, 0).at, origin.at)).toBeLessThan(0.001);
  expect(distance(origin.at, RUBBER)).toBeGreaterThan(1);
  const heading = yawToward(origin.at, RUBBER);
  expect(Math.abs(turnBy(0, sampleRoot(pitcher, walk.t0).yaw - heading, 1))).toBeLessThan(0.02);
  expect(distance(sampleRoot(pitcher, walk.t1).at, RUBBER)).toBeLessThan(0.001);
  expect(Math.abs(sampleRoot(pitcher, sign.t0).yaw)).toBeLessThan(0.02);
  expect(plantedDrift(pitcher, sign.t0)).toBeLessThan(0.02);
  // From a seat the same recovery has to fit without a camera cut.
  for (const pacing of ["brisk", "fast"] as const) {
    const shortened = buildPlayScript(next, { ...options, stage, pacing, fromStands: true });
    const arm = shortened.actors.find((a) => a.role === "P")!;
    const set = arm.segments.find((s) => s.motion === "pitch_set")!;
    expect(shortened.skips).toBeFalsy();
    expect(distance(sampleRoot(arm, 0).at, origin.at)).toBeLessThan(0.001);
    const root = sampleRoot(arm, set.t0);
    // The planted shuffle uses the nearest 5 cm in each axis.
    expect(distance(root.at, RUBBER)).toBeLessThan(0.04);
    expect(plantedDrift(arm, set.t0), pacing).toBeLessThan(0.02);
    expect(Math.abs(root.yaw)).toBeLessThan(0.02);
  }
  const fast = buildPlayScript(next, { ...options, stage, pacing: "fast" });
  const atCut = sampleRoot(fast.actors.find((a) => a.role === "P")!, 0);
  expect(distance(atCut.at, RUBBER)).toBeLessThan(0.001);
  expect(Math.abs(atCut.yaw)).toBeLessThan(0.02);
});

it.each([
  ["L", 160],
  ["R", 215],
] as const)(
  "keeps the return catch through the turn to walk back (%s, %i cm)",
  async (side, heightCm) => {
    const [first, next] = (await recordedGame(42, 12)).filter((e) => e.kind === "pitch");
    const id = first.pitcherId!;
    const show = (pitch: typeof first, stage: ReturnType<typeof stageAfter> | null) =>
      buildPlayScript(
        {
          ...pitch,
          before: {
            ...pitch.before,
            handednessByTeam: [{}, { [id]: side }],
            playerOverrides: [{}, { [id]: { physical: { heightCm, bulk: 0, softness: 0.3 } } }],
          },
        },
        { stage, pacing: "realistic", fromStands: true, movement: currentMovement },
      );
    const caught = show(first, null);
    const reset = show(next, stageAfter(caught));
    const pitcher = reset.actors.find((a) => a.role === "P")!;
    const walk = pitcher.segments.find((s) => s.motion === "walk")!;
    expect(pitcher.throws).toBe(side);
    expect(pitcher.physique.height * REFERENCE_HEIGHT).toBeCloseTo(heightCm);
    expect(reset.skips).toBeFalsy();
    const points = (script: typeof caught, t: number) => {
      const arm = script.actors.find((a) => a.role === "P")!;
      const { pose, root, scale } = sampleActor(arm, t);
      const joints = jointsOf(pose);
      return [
        toWorld(root, scale, joints.hand_l),
        toWorld(root, scale, joints.hand_r),
        toWorld(root, scale, joints.foot_l),
        toWorld(root, scale, joints.foot_r),
        sampleBall(script, t)!,
      ];
    };
    const gap = (before: Vec3[], after: Vec3[]) =>
      Math.max(...before.map((p, i) => Math.hypot(...p.map((v, j) => v - after[i][j]))));
    // From a seat there is no camera cut to hide a snap back to standing.
    const start = points(reset, 0);
    expect(gap(points(caught, caught.duration), start)).toBeLessThan(0.001);
    let last = start;
    let largest = 0;
    for (let i = 1; i / 120 < walk.t1 + 0.3; i++) {
      const now = points(reset, i / 120);
      largest = Math.max(largest, gap(last, now));
      last = now;
    }
    expect(largest).toBeLessThan(0.05);
    expect(points(reset, 0)).toEqual(start);
    expect(plantedDrift(pitcher, walk.t1)).toBeLessThan(0.02);
  },
);

it("finishes the closing step before changing the pitcher's stance at brisk speed", () => {
  // Seed 42, play 6 used to blend the shuffle straight into the set with both cleats down.
  let stage: ReturnType<typeof stageAfter> | null = null;
  let checked = 0;
  for (const event of playGame(42).events.slice(0, 7)) {
    const script = buildPlayScript(event, { stage, pacing: "brisk" });
    stage = stageAfter(script);
    const pitcher = script.actors.find((actor) => actor.role === "P")!;
    const step = pitcher.segments.find((seg) => seg.motion === "field_shuffle");
    if (!step) continue;
    const next = pitcher.segments.find(
      (seg) => seg.t0 >= step.t1 && seg.motion.startsWith("pitch_"),
    );
    if (!next) continue;
    // The sampler merges idle poses shorter than 0.2s with the following motion.
    expect(next.t0 - step.t1, "play " + event.seq).toBeGreaterThanOrEqual(0.2);
    expect(Math.abs(sampleRoot(pitcher, next.t0).yaw)).toBeLessThan(0.001);
    checked++;
  }
  expect(checked).toBeGreaterThan(0);
});

it("walks the pitcher back up to the rubber on his feet at brisk speed", () => {
  // Seen in a preview on 2026-12-30: he hopped backward in an infielder's low side steps.
  let stage: ReturnType<typeof stageAfter> | null = null;
  let checked = 0;
  for (const event of playGame(42).events.slice(0, 7)) {
    const script = buildPlayScript(event, { stage, pacing: "brisk" });
    stage = stageAfter(script);
    const pitcher = script.actors.find((actor) => actor.role === "P")!;
    const back = pitcher.segments.find((seg) => seg.params.slide);
    if (!back) continue;
    const stands = sampleActor(pitcher, 0).pose.pelvis[1];
    for (let t = back.t0; t < back.t1; t += 1 / 30) {
      const { pose, root } = sampleActor(pitcher, t);
      const joints = jointsOf(pose);
      const over = [joints.foot_l, joints.foot_r].map((foot) => {
        const [x, y, z] = toWorld(root, pitcher.physique.height, foot);
        return y - groundHeight(x, z);
      });
      const where = `play ${event.seq} at ${t.toFixed(2)} s`;
      // The ankle of a foot that stands is 9 cm up, and up to 12 as its heel comes off.
      expect(Math.min(...over), where).toBeLessThan(0.12);
      expect(pose.pelvis[1], where).toBeGreaterThan(stands - 0.12);
    }
    checked++;
  }
  expect(checked).toBeGreaterThan(2);
});
