import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { dropRealSwings, jointsOf, loadRealSwings } from "@blipit/scene3d/motion";
import { distance } from "@blipit/scene3d/motion/testProbe";
import { addScaled, cross, length, normalize, scale, sub } from "@blipit/scene3d/motion/vec";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { afterEach, expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "../timeline/buildScript";

afterEach(dropRealSwings);

const axisAt = (batter: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(batter, t);
  expect(pose.blades).toBeDefined();
  const world = toWorld(root, scale, pose.batDir!);
  return normalize(sub(world, toWorld(root, scale, [0, 0, 0])));
};

const bodyAt = (batter: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(batter, t);
  const joints = jointsOf(pose);
  return (bone: keyof typeof joints) => toWorld(root, scale, joints[bone]);
};

it.each([
  { hand: "R", seed: 42, pitch: 12, outcome: "foul" },
  { hand: "L", seed: 28006, pitch: 234, outcome: "in_play" },
] as const)(
  "carries the recorded $hand bat through contact and keeps the body continuous on a $outcome",
  async ({ hand, seed, pitch, outcome }) => {
    const [event] = await recordedGame(seed, pitch);
    if (event.kind !== "pitch" || !event.recorded?.launch?.bat)
      throw new Error("Missing recorded bat");
    expect(event.outcome).toBe(outcome);
    const bat = event.recorded.launch.bat;
    const script = buildPlayScript(event, {
      stage: null,
      pacing: "realistic",
      movement: currentMovement,
    });
    const batter = script.actors.find(({ role }) => role === "batter")!;
    const swing = batter.segments.find(({ motion }) => motion === "bat_swing")!;
    expect(swing.params.side).toBe(hand);
    const contact = script.thrownAt!;
    expect(contact).toBeGreaterThan(swing.t0);
    expect(contact).toBeLessThan(swing.t1);
    await loadRealSwings();

    // Verify the broadcast clock against the recorded surface contact in park coordinates.
    const center = addScaled(bat.point, bat.normal, BALL_RADIUS);
    expect(distance(sampleBall(script, contact)!, center)).toBeLessThan(0.001);

    // A frozen bat, or a lefty rotating the wrong way, could still meet the ball at this instant.
    // Measure the signed change in its world axis on either side. For uniform angular velocity
    // the centered chord has length 2 sin(speed * dt) times the axis's perpendicular component.
    const dt = 1 / 240;
    const speed = length(bat.angularVelocity);
    const chord = sub(axisAt(batter, contact + dt), axisAt(batter, contact - dt));
    const turn = scale(chord, speed / (2 * Math.sin(speed * dt)));
    const expected = cross(bat.angularVelocity, normalize(bat.direction));
    turn.forEach((component, i) => expect(component).toBeCloseTo(expected[i], 4));

    // Use the existing real-swing handover check (5 mm across 0.2 ms) on the final
    // skeleton in the park, including any root change into recovery or the run to first.
    for (const t of [contact, swing.t1]) {
      const before = bodyAt(batter, t - 1e-4);
      const after = bodyAt(batter, t + 1e-4);
      for (const bone of [
        "pelvis",
        "spine_03",
        "neck_01",
        "head",
        "upperarm_l",
        "upperarm_r",
        "hand_l",
        "hand_r",
      ] as const) {
        expect(distance(before(bone), after(bone)), `${bone} at ${t} s`).toBeLessThan(0.005);
      }
    }
  },
);
