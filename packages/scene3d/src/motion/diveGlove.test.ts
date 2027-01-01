import { beforeEach, expect, it, vi } from "vitest";

import { FOREARM, UPPER_ARM } from "./arms";
import { handPoints } from "./clearBody";
import { planDive, receiveDive } from "./diveGlove";
import { shoulderOf } from "./frame";
import { ballPoint, leanInto } from "./reach";
import { solveTorso } from "./solver";
import type { BodyPose } from "./types";
import { DEG, dot, length, sub } from "./vec";

// Use the real vector and two-link calculations, with a fixed socket,
// no body movement and a single point standing in for the leather.
vi.mock("./frame", (): Pick<typeof import("./frame"), "shoulderOf"> => ({ shoulderOf: vi.fn() }));
vi.mock("./solver", async (importOriginal) => {
  const math = await importOriginal<typeof import("./solver")>();
  return { ...math, solveTorso: vi.fn<typeof math.solveTorso>() };
});
vi.mock(
  "./clearBody",
  (): Pick<typeof import("./clearBody"), "handPoints"> => ({ handPoints: vi.fn() }),
);
vi.mock("./reach", async (importOriginal) => {
  const math = await importOriginal<typeof import("./reach")>();
  return { ...math, leanInto: vi.fn<typeof math.leanInto>() };
});
beforeEach(() => {
  vi.mocked(shoulderOf).mockReturnValue([0, UPPER_ARM, 0]);
  vi.mocked(solveTorso).mockReturnValue({} as ReturnType<typeof solveTorso>);
  vi.mocked(leanInto).mockImplementation((pose) => pose);
  vi.mocked(handPoints).mockReturnValue([[0, 0, 0]]);
});
const square = {
  handL: [FOREARM, 0, 0],
  handR: [-FOREARM, 0, 0],
  handDirL: [1, 0, 0],
  handDirR: [-1, 0, 0],
  palmL: [0, 0, 1],
  palmR: [0, 0, 1],
  elbowL: [0, -1, 0],
  elbowR: [0, -1, 0],
} as const satisfies Partial<BodyPose>;
const pose = square as BodyPose;
it.each(["L", "R"] as const)(
  "keeps a neutral wrist on the pocket and the other arm still (%s)",
  (throws) => {
    const grip = planDive(pose, pose, [0, 0, 1], throws, "glove");
    expect(grip).toEqual({ elbow: 0, turn: 0, flex: 0, wear: "glove" });
    const next = receiveDive(pose, pose, throws, grip, 1, 0);
    const left = throws === "R";
    expect(
      length(sub(ballPoint(next, "glove", throws), ballPoint(pose, "glove", throws))),
    ).toBeLessThan(1e-8);
    expect((left ? next.palmL : next.palmR)[2]).toBeCloseTo(1, 7);
    expect(left ? next.handR : next.handL).toBe(left ? pose.handR : pose.handL);
  },
);
it.each(["L", "R"] as const)("turns the forearm either way with the ball fixed (%s)", (throws) => {
  const from = ballPoint(pose, "glove", throws);
  const grip = planDive(pose, pose, [0, 1, 0], throws, "glove");
  expect(Math.abs(grip.turn)).toBeLessThanOrEqual(90 * DEG);
  expect(Math.abs(grip.flex)).toBeLessThanOrEqual(55 * DEG);
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const next = receiveDive(pose, pose, throws, grip, t, 0);
    expect(length(sub(ballPoint(next, "glove", throws), from))).toBeLessThan(1e-8);
    const palm = throws === "R" ? next.palmL : next.palmR;
    expect(dot(palm, throws === "R" ? next.handDirL : next.handDirR)).toBeCloseTo(0, 7);
    if (t === 1) expect(palm[1]).toBeGreaterThan(0.94);
  }
});
it("starts support only once the ball is in the glove", () => {
  const grip = { elbow: 0, turn: 0, flex: 0, wear: "first" } as const;
  vi.mocked(handPoints).mockReturnValue([[0, -0.04, 0]]);
  const at = (support: number) => receiveDive(pose, pose, "R", grip, 1, support);
  expect(at(0).handL[1]).toBeCloseTo(0, 7);
  expect(at(1).handL[1]).toBeGreaterThanOrEqual(0.04);
  expect(at(0.5).handL[1]).toBeGreaterThan(0);
  expect(at(0.5).handL[1]).toBeLessThan(at(1).handL[1]);
  expect(handPoints).toHaveBeenCalledWith(expect.anything(), "l", "first");
});
