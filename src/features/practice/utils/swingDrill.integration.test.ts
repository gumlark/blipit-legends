import "fake-indexeddb/auto";

import { forcedThrowOf } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf, loadPracticeMotion } from "@blipit/scene3d/motion";
import { BAT, GRIP, handPoint } from "@blipit/scene3d/motion/skeleton";
import { addScaled, axisAngle, length, normalize, rotate, sub } from "@blipit/scene3d/motion/vec";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { showPitch, showSwing } from "./livePitch";
import { loadDrill } from "./swingDrill";

const xyz = ({ x, y, z }: { x: number; y: number; z: number }): Vec3 => [x, y, z];
const distance = (a: Vec3, b: Vec3) => length(sub(a, b));

it("samples the offline middle grip and barrel through scheduled zero", async () => {
  const rows = await loadPracticeMotion();
  expect(rows).toHaveLength(81);
  const [time, knob, tip] = rows[40]!;
  expect(time).toBe(0);
  expect(distance(knob, [0.15192635, 0.91334394, 0.29733939])).toBeLessThan(1e-7);
  expect(distance(tip, [0.15336589, 0.68517585, 1.12651805])).toBeLessThan(1e-7);
});

it.each([
  ["R", 173],
  ["R", 183],
  ["L", 183],
  ["L", 198],
] as const)("keeps %s at %i cm on the actual moving bat", async (hand, heightCm) => {
  const base = await loadGamePhysics();
  const physics = { ...base, measuredBat: await loadDrill() };
  const view = structuredClone(startEngineGame().view());
  const id = view.lineupOrder[0][0]!;
  view.handednessByTeam[0][id] = hand;
  view.playerOverrides[0][id] = {
    ...view.playerOverrides[0][id],
    physical: { heightCm, weightKg: 85, bulk: 0, softness: 0 },
  };
  const game = practiceGame(view, 7, physics, true);
  // Compensate for this fixture pitcher's low fastball. Check the actual
  // arrival rather than assuming the call put it down the middle.
  const call = {
    kind: game.kinds[0]!,
    target: { x: 0, y: 1.1 },
    forced: forcedThrowOf(game.pitcher, game.kinds[0]!),
  };
  const pitch = game.pitch(1, call);
  expect(Math.abs(pitch.flight.spot.y)).toBeLessThan(0.05);
  const watched = showPitch(pitch.answer({ swing: false }));
  const cut = {
    swing: true,
    at: pitch.flight.arrives,
    aim: pitch.flight.spot,
    shape: { loft: 0 },
  } as const;
  const event = pitch.answer(cut);
  const { script, cracks } = showSwing(watched, event, {
    now: watched.plate - 0.14,
    swings: watched.plate,
  });
  const batter = script.actors.find((t) => t.role === "batter")!;
  const { stroke, launch, flight, swing } = event.recorded!;
  expect(stroke).toHaveLength(80);
  expect(launch?.bat).toBeDefined();
  if (swing.swing !== true || !launch?.bat || !stroke) throw Error("Expected a hit");
  expect(batter.drill).toBe(true);
  expect(distance(sampleBall(script, cracks)!, launch.origin!)).toBeLessThan(0.001);
  const before = batter.segments.findLast((s) => s.motion === "bat_swing" && s.t0 < cracks)!;
  expect(before.params.side).toBe(hand);
  const phase = flight.arrives + launch.after! - swing.at;
  for (const dt of [-0.034, -0.01, 0, 0.01, 0.034]) {
    const at = cracks + dt / (dt < 0 ? (before.rate ?? 1) : 1);
    const { pose, root, scale } = sampleActor(batter, at);
    expect(pose.blades).toBeDefined();
    const joints = jointsOf(pose);
    const world = (v: Vec3) => toWorld(root, scale, v);
    const left = world(
      handPoint("l", { wrist: joints.hand_l, dir: pose.handDirL, palm: pose.palmL }, GRIP),
    );
    const right = world(
      handPoint("r", { wrist: joints.hand_r, dir: pose.handDirR, palm: pose.palmR }, GRIP),
    );
    const [grip, top] = hand === "R" ? [left, right] : [right, left];
    const axis = normalize(sub(world(pose.batDir!), world([0, 0, 0])));
    const part = stroke.find((row) => phase + dt <= row.offset + row.duration) ?? stroke.at(-1)!;
    const elapsed = phase + dt - part.offset;
    const spin = xyz(part.angularVelocity);
    const goal =
      dt === 0
        ? launch.bat.direction
        : rotate(axisAngle(normalize(spin), elapsed * length(spin)), xyz(part.direction));
    const pivot =
      dt === 0 ? launch.bat.pivot : addScaled(xyz(part.pivot), xyz(part.velocity), elapsed);
    const off = (station: number) =>
      distance(addScaled(grip, axis, station - 0.07), addScaled(pivot, goal, station - 0.0165));
    const upper = distance(top, addScaled(grip, axis, BAT.topHand * scale));
    // World-space targets include the contact interval's moving pivot.
    const lead = hand === "R" ? joints.ball_l : joints.ball_r;
    expect(lead[1] * scale).toBeLessThan(0.045);
    if (dt === 0) expect(lead[1] * scale).toBeLessThan(0.031);
    expect(off(0)).toBeLessThan(0.001);
    expect(off(0.86)).toBeLessThan(0.001);
    expect(upper).toBeLessThan(0.001);
  }
  // The ball has left the bat, but both hands are still on the handle.
  // A wrist target by itself doesn't prove that the arm reached it.
  for (const ms of [60, 80, 100, 120]) {
    const { pose } = sampleActor(batter, cracks + ms / 1000);
    const joints = jointsOf(pose);
    expect(distance(joints.hand_l, pose.handL)).toBeLessThan(0.001);
    expect(distance(joints.hand_r, pose.handR)).toBeLessThan(0.001);
  }
  for (const timing of [-0.2, 0.2]) {
    const missed = pitch.answer({ ...cut, at: cut.at + timing });
    expect(missed.recorded?.launch).toBeNull();
    expect(missed.recorded?.bat).toBeDefined();
  }
  expect(pitch.answer({ swing: false }).recorded?.stroke).toBeUndefined();
  expect(base.measuredBat).toBeUndefined();
  const regular = practiceGame(view, 7, base).pitch(1, call).answer(cut);
  expect(regular.recorded?.drill).toBeUndefined();
  expect(regular.recorded?.stroke).toBeUndefined();
});
