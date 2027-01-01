import { beforeEach, describe, expect, it, vi } from "vitest";

import { sampleMotion } from "../motion";
import { jointsOf } from "../motion/solver";
import type { BodyPose } from "../motion/types";
import type { Knocked } from "../physics/bodyFall";
import { knockedDown, planFall } from "./knockedDown";
import { blendPoses, movePose, rollOver } from "./poseBlend";
import type { Root } from "./sampling";
import type { KnockedDown } from "./types";

vi.mock(
  "../motion",
  (): Pick<typeof import("../motion"), "sampleMotion"> => ({ sampleMotion: vi.fn() }),
);
vi.mock(
  "../motion/solver",
  (): Pick<typeof import("../motion/solver"), "jointsOf"> => ({
    jointsOf: vi.fn(),
  }),
);
vi.mock(
  "../physics/bodyFall",
  (): Pick<typeof import("../physics/bodyFall"), "KEPT"> => ({ KEPT: 60 }),
);
vi.mock(
  "./poseBlend",
  (): Pick<
    typeof import("./poseBlend"),
    "blendPoses" | "movePose" | "rollOver" | "sampleFall"
  > => ({
    blendPoses: vi.fn(),
    movePose: vi.fn(),
    rollOver: vi.fn(),
    sampleFall: (a: BodyPose) => a,
  }),
);

const makePose = (height: number): BodyPose => ({
  pelvis: [0, height, 0],
  pelvisRot: [0, 0, 0],
  chestRot: [0, 0, 0],
  headRot: [0, 0, 0],
  handL: [0.4, 0.8, 0],
  handR: [-0.4, 0.8, 0],
  handDirL: [0, -1, 0],
  handDirR: [0, -1, 0],
  palmL: [-1, 0, 0],
  palmR: [1, 0, 0],
  elbowL: [0, 0, -1],
  elbowR: [0, 0, -1],
  kneeL: [0, 0, 1],
  kneeR: [0, 0, 1],
  footL: [0.1, 0, 0],
  footR: [-0.1, 0, 0],
  footRotL: [0, 0],
  footRotR: [0, 0],
  gripL: 0,
  gripR: 0,
  batDir: null,
});
const pose = makePose(1);
const prone = makePose(0.12);
const recovery = makePose(0.36);
const actor = {
  body: { weightKg: 95, heightCm: 186, bulk: 0.2, softness: 0.1 },
  size: 1.1,
  rootAt: (t: number): Root => ({
    at: [2.2 * t, 1],
    yaw: Math.PI / 2,
    speed: 2.2,
    travelled: 2.2 * t,
  }),
  poseAt: vi.fn<(t: number) => BodyPose>(() => pose),
};
const hit = (): KnockedDown => ({ t: 2, until: 4.5, push: [2.2, 0], velocity: [0, 5.5] });

describe("one recorded knockdown", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(jointsOf, { partial: true }).mockReturnValue({
      head: [-1, 0, 0],
      pelvis: [0, 0, 0],
    });
    vi.mocked(sampleMotion).mockReturnValue(recovery);
    vi.mocked(blendPoses).mockImplementation((first) => first);
    vi.mocked(movePose).mockImplementation((p) => p);
    vi.mocked(rollOver).mockReturnValue(recovery);
  });

  it("transforms the impact, trajectory and body once, even when replay seeks backward", () => {
    const down = hit();
    const solve = vi.fn<(input: Knocked) => BodyPose[]>(() => [prone, prone]);
    for (const t of [1, 4.75]) expect(knockedDown(down, actor, { t, pose })).toBe(pose);
    expect(solve).not.toHaveBeenCalled();
    planFall(solve, down, actor);
    expect(solve).toHaveBeenCalledTimes(1);
    const copy = structuredClone(down);
    expect(copy.frames).toEqual([prone, prone]);
    planFall(solve, copy, actor);
    for (const t of [2.5, 2.1]) expect(knockedDown(copy, actor, { t, pose })).toBe(copy.frames![0]);
    expect(actor.poseAt.mock.calls).toEqual([[1.98], [2]]);
    expect(solve).toHaveBeenCalledTimes(1);
    const [record] = solve.mock.calls[0];
    expect(record.body).toEqual(actor.body);
    expect(record.seconds).toBeCloseTo(1.35);
    expect(record.velocity[0]).toBeCloseTo(-5);
    expect(record.velocity[2]).toBeCloseTo(0);
    expect(record.push[0]).toBeCloseTo(0);
    expect(record.push[2]).toBeCloseTo(2);
    expect(record.track(0.5)[1]).toBeCloseTo(1);
    expect(knockedDown(copy, actor, { t: 3, pose })).toBe(recovery);
    expect(rollOver).toHaveBeenCalledWith(prone, recovery, expect.any(Number));
    expect(sampleMotion).toHaveBeenCalledWith("field_dive", 1.12, { side: "L" });
    knockedDown(copy, actor, { t: 4.625, pose });
    expect(blendPoses).toHaveBeenLastCalledWith(recovery, pose, 0.5);
    expect(solve).toHaveBeenCalledTimes(1);
  });

  it("turns only the earlier pose into impact axes without adding the root's travel", () => {
    const down = hit();
    const solve = vi.fn<(input: Knocked) => BodyPose[]>(() => [prone, prone]);
    const before = makePose(0.95);
    const turned = makePose(0.96);
    vi.mocked(movePose).mockReturnValueOnce(turned);
    planFall(solve, down, {
      ...actor,
      rootAt: (t) => ({
        ...actor.rootAt(t),
        yaw: t < down.t ? Math.PI - 0.02 : -Math.PI + 0.02,
      }),
      poseAt: (t) => (t < down.t ? before : pose),
    });
    expect(movePose).toHaveBeenCalledExactlyOnceWith(before, 0, 0, expect.closeTo(-0.04, 10));
    const [record] = solve.mock.calls[0];
    expect(record.poses[0]).toBe(turned);
    expect(record.poses[1]).toBe(pose);
  });

  it("blends into and out of the recovery on the same clock before physics loads", () => {
    const down = hit();
    knockedDown(down, actor, { t: 2.2, pose });
    expect(blendPoses).toHaveBeenLastCalledWith(pose, recovery, expect.closeTo(0.5));
    knockedDown(down, actor, { t: 4.625, pose });
    expect(blendPoses).toHaveBeenLastCalledWith(recovery, pose, 0.5);
    expect(actor.poseAt).not.toHaveBeenCalled();
  });
});
