import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { dropRealSwings, jointsOf, loadRealSwings } from "@blipit/scene3d/motion";
import { BAT, GRIP, handPoint } from "@blipit/scene3d/motion/skeleton";
import { distance } from "@blipit/scene3d/motion/testProbe";
import { addScaled, clamp, dot, length, normalize, sub } from "@blipit/scene3d/motion/vec";
import { sampleActor, sampleBall, toLocal } from "@blipit/scene3d/timeline/sampling";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { afterEach, expect, it } from "vitest";

import right from "@test/plays/42-12.json";
import left from "@test/plays/28006-234.json";

import { buildPlayScript } from "../timeline/buildScript";

afterEach(dropRealSwings);

// The original review play and a recorded lefty. These include the engine bat that
// the scripted samples lack. Test the solved wrists, which may stop short of a requested grip.
it.each([
  ["R", right[0]],
  ["L", left[0]],
] as const)(
  "keeps a %s batter on the engine bat through a recorded contact",
  async (side, saved) => {
    const event = structuredClone(saved) as unknown as PitchEvent;
    const launch = event.recorded!.launch!;
    expect(launch.bat).toBeDefined();
    const script = buildPlayScript(event, { pacing: "realistic", stage: null });
    const batter = script.actors.find((a) => a.role === "batter")!;
    const segment = batter.segments.find((s) => s.motion === "bat_swing")!;
    expect(segment.params.side).toBe(side);
    const { pivot, direction, gripOffset } = segment.params.impact!;
    const pitch = script.ball.find(
      (s) => s.kind === "flight" && s.from[2] < -15 && s.from[2] > -18 && s.spin,
    )!;
    const met = pitch.t0 + event.recorded!.flight.arrives + launch.after!;
    const ball = sampleBall(script, met)!;
    expect(distance(ball, launch.origin!)).toBeLessThan(0.001);
    expect(sampleActor(batter, met).pose.blades).toBeUndefined();
    await loadRealSwings();
    const { pose, root, scale } = sampleActor(batter, met);
    expect(pose.blades).toBeDefined();
    const j = jointsOf(pose);
    const l = handPoint("l", { wrist: j.hand_l, dir: pose.handDirL, palm: pose.palmL }, GRIP);
    const r = handPoint("r", { wrist: j.hand_r, dir: pose.handDirR, palm: pose.palmR }, GRIP);
    const [grip, top] = side === "R" ? [l, r] : [r, l];
    const axis = normalize(pose.batDir!);
    expect(dot(axis, direction)).toBeGreaterThan(0.999);
    expect(length(sub(grip, addScaled(pivot, direction, gripOffset))) * scale).toBeLessThan(0.01);
    const up = dot(sub(top, grip), axis);
    expect(Math.abs(up - BAT.topHand)).toBeLessThan(0.015);
    expect(distance(top, addScaled(grip, axis, up)) * scale).toBeLessThan(0.012);
    const center = toLocal(root, scale, ball);
    const at = clamp(dot(sub(center, grip), axis), 0, BAT.barrelEnd);
    const separation = distance(center, addScaled(grip, axis, at)) * scale;
    expect(Math.abs(separation - (BALL_RADIUS + 0.033))).toBeLessThan(0.01);
    expect(sampleBall(script, met)).toEqual(ball);
  },
);
