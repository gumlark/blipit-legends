import { batterSpot, distance, type GroundPoint } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { jointsOf } from "@blipit/scene3d/motion";
import { REFERENCE_HEIGHT } from "@blipit/scene3d/motion/physique";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { sendOff } from "./assemble";
import { buildPlayScript } from "./buildScript";
import { ScriptDraft } from "./scriptDraft";
import { stageAfter } from "./stage";

/** Follow solved cleats from a full plant through lift-off while the hitter changes direction. */
const checkWalk = (track: ActorTrack, from: number, until: number) => {
  const marks: Partial<Record<"l" | "r", GroundPoint>> = {};
  let slide = 0;
  let steps = 0;
  let speed = sampleRoot(track, from).speed;
  let change = 0;
  for (let n = 0; from + n / 60 < until; n++) {
    const { root, pose, scale } = sampleActor(track, from + n / 60);
    const joints = jointsOf(pose);
    const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
    change = Math.max(change, Math.abs(speed - root.speed));
    speed = root.speed;
    for (const side of ["l", "r"] as const) {
      const [x, y, z] = toWorld(root, scale, solePoint(feet, side));
      const pitch = (side === "l" ? pose.footRotL : pose.footRotR)[1];
      if (Math.abs(y - groundHeight(x, z)) < 0.005 && Math.abs(pitch) < 0.21) {
        if (!marks[side]) steps++;
        marks[side] ??= [x, z];
        slide = Math.max(slide, distance(marks[side], [x, z]));
      } else marks[side] = undefined;
    }
  }
  expect(steps).toBeGreaterThan(4);
  expect(slide).toBeLessThan(0.01);
  expect(change).toBeLessThan(0.25);
};

it("keeps the strikeout walk through the cut while the new hitter turns into the box", async () => {
  const pitches = recordedGame(42, 12, await loadGameEngine()).filter((e) => e.kind === "pitch");
  const i = pitches.findIndex((p) => p.result === "strikeout" && !p.endsHalf);
  expect(i).toBeGreaterThanOrEqual(0);
  const options = { pacing: "realistic" as const, movement: currentMovement };
  const struck = buildPlayScript(pitches[i], { ...options, stage: null });
  const stage = stageAfter(struck);
  const next = buildPlayScript(pitches[i + 1], { ...options, stage });
  const player = stage.players.find((a) => a.role === "batter")!;
  const original = struck.actors.find((a) => a.role === "batter")!;
  const outgoing = next.actors.filter(
    (a) =>
      a.playerId === player.playerId &&
      a.team === player.team &&
      a.visible[0] <= 0 &&
      a.visible[1] > 0,
  );
  expect(outgoing).toHaveLength(1);
  const [exit] = outgoing;
  const arriving = next.actors.find((a) => a.role === "batter")!;
  const approach = arriving.segments.find((s) => s.motion === "bat_walk")!;
  const departure = original.segments.find(
    (s) => s.motion === "bat_walk" && s.t1 > struck.duration,
  )!;
  checkWalk(original, departure.t0, struck.duration);
  checkWalk(arriving, approach.t0, approach.t1);
  checkWalk(exit, 0, 3);
  expect(exit.visible[1]).toBeCloseTo(departure.t1 - struck.duration);
  expect(exit.visible[1]).toBeLessThan(approach.t1);
  const onDeck = next.actors.find((a) => a.role === "on_deck")!;
  let clearance = Infinity;
  for (let t = 0; t < exit.visible[1]; t += 0.05) {
    clearance = Math.min(clearance, distance(sampleRoot(exit, t).at, sampleRoot(onDeck, t).at));
  }
  expect(clearance).toBeGreaterThan(0.95);
  const a = sampleActor(original, struck.duration);
  const b = sampleActor(exit, 0);
  expect(a.hasBat && b.hasBat && !!b.pose.batDir).toBe(true);
  expect(b.root.speed).toBeCloseTo(a.root.speed);
  expect(distance(a.root.at, b.root.at)).toBeLessThan(0.001);
  expect(Math.cos(a.root.yaw - b.root.yaw)).toBeCloseTo(1);
  // A matching position alone still allows a reset to the wrong foot.
  for (const joint of ["foot_l", "foot_r", "hand_l", "hand_r"] as const) {
    const before = toWorld(a.root, a.scale, jointsOf(a.pose)[joint]);
    const after = toWorld(b.root, b.scale, jointsOf(b.pose)[joint]);
    expect(Math.hypot(...before.map((x, n) => x - after[n]))).toBeLessThan(0.01);
  }
  // An early deadline must still get the hitter off the field on time.
  const draft = new ScriptDraft(pitches[i + 1].before);
  const gone = exit.visible[1] - 1;
  sendOff(draft, player, { index: 0, gone, edits: false, others: [], arrivals: new Map() });
  const hurried = draft.get("exit_0").track;
  expect(hurried.visible[1]).toBeLessThanOrEqual(gone + 1e-6);
  expect(hurried.segments[0].t0).toBe(0);
}, 30000);

it.each(["L", "R"] as const)(
  "steps into the %s box at every height",
  async (side) => {
    const pitches = recordedGame(42, 12, await loadGameEngine()).filter((e) => e.kind === "pitch");
    const index = pitches.findIndex((p) => p.result === "strikeout" && !p.endsHalf);
    expect(index).toBeGreaterThanOrEqual(0);
    const next = pitches[index + 1];
    expect(next.battingTeam).toBe(0);
    const id = next.batterId;
    let timing: number[] | undefined;
    for (const heightCm of [REFERENCE_HEIGHT, 170, 201]) {
      const show = (pitch: typeof next, stage: ReturnType<typeof stageAfter> | null) =>
        buildPlayScript(
          {
            ...pitch,
            before: {
              ...pitch.before,
              handednessByTeam: [{ [id]: side }, {}],
              playerOverrides: [{ [id]: { physical: { heightCm, bulk: 0, softness: 0.3 } } }, {}],
            },
          },
          { stage, pacing: "realistic", movement: currentMovement },
        );
      const struck = show(pitches[index], null);
      const script = show(next, stageAfter(struck));
      const batter = script.actors.find((a) => a.role === "batter")!;
      expect(batter.physique.height * REFERENCE_HEIGHT).toBeCloseTo(heightCm);
      const walk = batter.segments.find((s) => s.motion === "bat_walk")!;
      const step = batter.segments.find((s) => s.motion === "bat_step_in")!;
      const times = [walk.t0, walk.t1, step.t0, step.t1];
      timing ??= times;
      expect(times).toEqual(timing);
      expect(batter.segments.find((s) => s.t0 === step.t1)?.motion).toBe("bat_stance");
      checkWalk(batter, walk.t0, walk.t1);
      const target = batterSpot(side);
      expect(distance(sampleRoot(batter, step.t1).at, target), String(heightCm)).toBeLessThan(
        0.001,
      );
      expect(distance(sampleRoot(batter, step.t1 + 0.2).at, target)).toBeLessThan(0.001);
      // A correction must not jump the planted feet into place as the stance begins.
      const soles = (t: number) => {
        const { pose, root, scale } = sampleActor(batter, t);
        const joints = jointsOf(pose);
        const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
        return (["l", "r"] as const).map((foot) => toWorld(root, scale, solePoint(feet, foot)));
      };
      const before = soles(step.t1 - 0.001);
      const after = soles(step.t1 + 0.001);
      before.forEach((p, i) =>
        expect(Math.hypot(...p.map((v, j) => v - after[i][j]))).toBeLessThan(0.01),
      );
    }
  },
  30000,
);
