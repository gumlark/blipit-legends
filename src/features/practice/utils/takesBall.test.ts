import "fake-indexeddb/auto";

import { BASKET, basketSpot } from "@blipit/scene3d/field/ballBasket";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { followOn } from "./followOn";
import { showPitch } from "./livePitch";

const FRAME = 1 / 60;
let physics: Awaited<ReturnType<typeof loadGamePhysics>>;
beforeAll(async () => {
  physics = await loadGamePhysics();
});

const gameOf = (id: string, arm: "L" | "R"): PracticeGame => {
  const view = startEngineGame().view();
  const was = view.rosterPitchers[1][view.activePitcherIdx[1]]!;
  const his = JSON.parse(JSON.stringify(view).replaceAll(`"${was}"`, `"${id}"`)) as typeof view;
  const handednessByTeam = his.handednessByTeam.map((hands) => ({ ...hands, [id]: arm }));
  return practiceGame({ ...his, handednessByTeam } as typeof view, 7, physics);
};

type Joint = keyof ReturnType<typeof jointsOf>;
const bodyAt = (track: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(track, t);
  const joints = jointsOf(pose);
  return (joint: Joint): Vec3 => toWorld(root, scale, joints[joint]);
};
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The second pitch, after the first was let go and a tap or the clock asked for the next one. */
const goesOn = ({ id, arm, after, isEmpty = false }: Case) => {
  const game = gameOf(id, arm);
  const call = { kind: game.kinds[0]!, target: { x: 0, y: 0 } };
  const shown = (n: number) => showPitch(game.pitch(n, call).answer({ swing: false }));
  const last = shown(1);
  const next = followOn(
    shown(2),
    { script: last.script, time: last.plate + after },
    isEmpty ? 0 : 9,
  );
  const track = next.pitch.script.actors.find(({ role }) => role === "P")!;
  return { ...next, track, release: next.pitch.release };
};
interface Case {
  id: string;
  arm: "L" | "R";
  after: number;
  isEmpty?: boolean;
}
// The first one winds up, the second throws from the stretch.
const CASES: Case[] = ["H-arm1", "pitcher-7"].flatMap((id) =>
  (["R", "L"] as const).flatMap((arm) => [
    { id, arm, after: 0.6 },
    { id, arm, after: 1.6 },
    { id, arm, after: 0.65, isEmpty: true },
  ]),
);

describe("the pitcher fetches his next ball", () => {
  it.each(CASES)("upright, at a walk: $id $arm, $after s, empty: $isEmpty", (one) => {
    const { track, takes } = goesOn(one);
    expect(track.throws).toBe(one.arm);
    const walk = track.segments.find(({ motion }) => motion === "walk")!;
    expect(track.segments.some(({ motion }) => motion === "field_shuffle")).toBe(false);
    expect(walk.t1).toBeLessThan(takes);
    // No slow motion while the catcher fills the basket.
    expect(walk.t1 - walk.t0).toBeLessThan(2);
    for (let t = walk.t0 + 0.4; t < walk.t1; t += FRAME) {
      const joint = bodyAt(track, t);
      const [hips, neck] = [joint("pelvis"), joint("neck_01")];
      // Never bent over: the neck is well above the hips, not in front of them.
      expect((neck[1] - hips[1]) / apart(neck, hips), t.toFixed(2)).toBeGreaterThan(0.93);
    }
  });

  it.each(CASES)("without sliding: $id $arm, $after s, empty: $isEmpty", (one) => {
    const { track, begins, release } = goesOn(one);
    let slid = 0;
    for (let t = begins; t < release - 1.8; t += FRAME) {
      const [was, is] = [bodyAt(track, t), bodyAt(track, t + FRAME)];
      const moved = (["ball_l", "ball_r"] as const).map((foot) => apart(was(foot), is(foot)));
      // One foot stands while the other steps. They change over within a few pictures.
      slid = Math.min(...moved) / FRAME > 1 ? slid + Math.min(...moved) : 0;
      expect(slid, (t - release).toFixed(2)).toBeLessThan(0.15);
    }
  });

  it.each(CASES)("out of the basket, with his hand: $id $arm, $after s, empty: $isEmpty", (one) => {
    const { track, pitch, begins, takes, release } = goesOn(one);
    const [x, floor, z] = basketSpot(one.arm);
    const ball = sampleBall(pitch.script, takes)!;
    expect(Math.max(Math.abs(ball[0] - x), Math.abs(ball[2] - z))).toBeLessThan(BASKET.half - 0.05);
    expect(ball[1]).toBeLessThan(floor + BASKET.rim);
    // The hand goes in from above, not through the wires.
    const [hand, thrown] = one.arm === "R" ? (["hand_r", "fingers_r"] as const) : (["hand_l", "fingers_l"] as const); // prettier-ignore
    for (let t = takes - 0.5; t < release - 1.8; t += FRAME) {
      const joint = bodyAt(track, t);
      for (const at of [joint(hand), joint(thrown)])
        if (at[1] < floor + BASKET.rim && at[1] > floor + BASKET.floor)
          expect(Math.abs(Math.max(Math.abs(at[0] - x), Math.abs(at[2] - z)) - BASKET.half), (t - release).toFixed(2)).toBeGreaterThan(0.02); // prettier-ignore
    }
    const feet = ["thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "ball_r"] as const; // prettier-ignore
    for (let t = begins; t < release + 1; t += FRAME) {
      const joint = bodyAt(track, t);
      for (const name of feet) {
        const at = joint(name);
        if (at[1] > floor + BASKET.rim) continue;
        const gap = Math.max(Math.abs(at[0] - x), Math.abs(at[2] - z)) - BASKET.half;
        expect(gap, `${name} ${(t - release).toFixed(2)}`).toBeGreaterThan(0.08);
      }
    }
  });
});
