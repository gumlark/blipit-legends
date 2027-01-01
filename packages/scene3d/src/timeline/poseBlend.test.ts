import { beforeEach, expect, it, vi } from "vitest";

import { blendArms } from "../motion";
import { makePose } from "../motion/bodyPose.testHelper";
import type { BodyPose } from "../motion/types";
import { blendPoses, movePose, rollOver, sampleFall } from "./poseBlend";
import { supportElbow } from "./rollSupport";

vi.mock(
  "../motion",
  async (): Promise<Pick<typeof import("../motion"), "blendArms" | "mixLoose" | "mixFingers">> => {
    const { mixLoose, mixFingers } = await import("../motion/pose");
    return { blendArms: vi.fn(), mixLoose, mixFingers };
  },
);
vi.mock("./rollSupport", async (original) => ({
  ...(await original<typeof import("./rollSupport")>()),
  supportElbow: vi.fn<typeof supportElbow>(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(blendArms).mockImplementation(({ body }) => body);
});

it("moves the impact into the new frame without translating directions or turning local joints", () => {
  const pose: BodyPose = {
    ...makePose(1),
    pelvis: [1, 1, 2],
    pelvisRot: [0.3, 0.2, -0.1],
    chestRot: [-0.1, 0.2, 0.3],
    headRot: [0.2, 0, -0.3],
    footRotL: [0.1, 0.2],
    batDir: [0, 0, 1],
  };
  const original = structuredClone(pose);
  const turn = Math.PI / 2;
  const moved = movePose(pose, 3, -2, turn);
  expect(moved.pelvis).toEqual([5, 1, expect.closeTo(-3, 8)]);
  expect(moved.handL).toEqual([3, 0.8, -2.4]);
  expect(moved.footR).toEqual([3, 0, -1.9]);
  expect(moved.pelvisRot).toEqual([turn + 0.3, 0.2, -0.1]);
  expect(moved.footRotL).toEqual([turn + 0.1, 0.2]);
  expect(moved.footRotR).toEqual([turn, 0]);
  expect(moved.chestRot).toEqual(pose.chestRot);
  expect(moved.headRot).toEqual(pose.headRot);
  expect(moved.palmR).toEqual([expect.closeTo(0, 8), 0, -1]);
  expect(moved.elbowL).toEqual([-1, 0, expect.closeTo(0, 8)]);
  expect(moved.batDir).toEqual([1, 0, expect.closeTo(0, 8)]);
  expect(pose).toEqual(original);
});

it("samples the solved wrist path and takes the short turn across the yaw boundary", () => {
  const from: BodyPose = { ...makePose(1), pelvisRot: [Math.PI - 0.1, 0, 0] };
  const to: BodyPose = {
    ...makePose(0.2),
    pelvisRot: [-Math.PI + 0.1, 0, 0],
    handL: [0.2, 0.2, 0.4],
    handDirL: [1, 0, 0],
    kneeR: [0, 0, -1],
  };
  const half = sampleFall(from, to, 0.5);
  expect(sampleFall(from, to, 0)).toBe(from);
  expect(sampleFall(from, to, 1)).toBe(to);
  expect(half.pelvis).toEqual([0, 0.6, 0]);
  expect(Math.abs(half.pelvisRot[0])).toBeCloseTo(Math.PI, 8);
  expect(half.handL).toEqual([expect.closeTo(0.3, 8), 0.5, 0.2]);
  expect(half.handDirL).toEqual([
    expect.closeTo(Math.SQRT1_2, 8),
    expect.closeTo(-Math.SQRT1_2, 8),
    0,
  ]);
  expect(half.kneeR).toEqual(to.kneeR);
  expect(blendArms).not.toHaveBeenCalled();
});

it("shares the recorded shoulders, spine and foot roll through a swing transition in either direction", () => {
  const other = makePose(1);
  const recorded: BodyPose = {
    ...other,
    blades: [
      [0, 0, 0, 1],
      [1, 0, 0, 0],
    ],
    learned: 0.6,
    rolls: [0.4, -0.2],
  };
  for (const pose of [blendPoses(other, recorded, 0.25), blendPoses(recorded, other, 0.75)]) {
    expect(pose.learned).toBeCloseTo(0.15, 10);
    expect(pose.blades).toEqual(recorded.blades);
    expect(pose.rolls).toEqual([expect.closeTo(0.1, 10), expect.closeTo(-0.05, 10)]);
  }
});

it("turns the shoulders in proportion to the active part of each swing", () => {
  const flat: BodyPose = {
    ...makePose(1),
    blades: [
      [0, 0, 0, 1],
      [0, 0, 0, 1],
    ],
  };
  const q = Math.SQRT1_2;
  const turned: BodyPose = {
    ...flat,
    blades: [
      [0, q, 0, q],
      [0, -q, 0, q],
    ],
    learned: 0.25,
  };
  const halfway = blendPoses(flat, turned, 0.8);
  // At 80% the two recordings contribute equally (0.2 and 0.8 × 0.25).
  expect(halfway.learned).toBeCloseTo(0.4, 10);
  expect(halfway.blades?.[0][1]).toBeCloseTo(Math.sin(Math.PI / 8), 8);
  expect(halfway.blades?.[1][1]).toBeCloseTo(-Math.sin(Math.PI / 8), 8);
});

it("passes the interpolated body and grip to the arm planner only between poses", () => {
  const a = makePose(0.2);
  const b = { ...makePose(1), gripR: 1, inGlove: 0.8 };
  expect(blendPoses(a, b, 0)).toBe(a);
  expect(blendPoses(a, b, 1)).toBe(b);
  const pose = blendPoses(a, b, 0.25);
  expect(pose.pelvis).toEqual([0, 0.4, 0]);
  expect(pose.gripR).toBe(0.25);
  expect(pose.inGlove).toBe(0.2);
  expect(blendArms).toHaveBeenCalledExactlyOnceWith({ a, b, body: pose }, 0.25);
});

it("rolls limbs around the hips, keeps the lower hand above dirt and uses both supported elbows", () => {
  const a: BodyPose = {
    ...makePose(0.2),
    handL: [0.4, 0.2, 0],
    handR: [-0.4, 0.2, 0],
    footL: [0.1, 0.2, -0.8],
  };
  const b: BodyPose = {
    ...a,
    pelvisRot: [0, 0, Math.PI],
    handL: [-0.4, 0.2, 0],
    handR: [0.4, 0.2, 0],
    footL: [-0.1, 0.2, -0.8],
  };
  vi.mocked(supportElbow).mockReturnValueOnce([0, 1, 0]).mockReturnValueOnce([0, 0, 1]);
  const roll = rollOver(a, b, 0.5);
  expect(roll.pelvis[1]).toBeCloseTo(0.3, 8);
  expect(roll.pelvisRot[2]).toBeCloseTo(Math.PI / 2, 8);
  expect(roll.handL).toEqual([expect.closeTo(0, 8), expect.closeTo(0.7, 8), 0]);
  expect(roll.handR).toEqual([expect.closeTo(0, 8), 0.05, 0]);
  expect(roll.footL).toEqual([expect.closeTo(0, 8), expect.closeTo(0.4, 8), -0.8]);
  expect(supportElbow).toHaveBeenCalledTimes(2);
  expect(roll.elbowL).toEqual([0, 1, 0]);
  expect(roll.elbowR).toEqual([0, 0, 1]);
});
