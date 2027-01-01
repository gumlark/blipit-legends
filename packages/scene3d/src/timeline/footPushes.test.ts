import { beforeEach, describe, expect, it, vi } from "vitest";

import { isOnDirt } from "../field/surface";
import { solePoint } from "../motion/reach";
import { footPushes } from "./footPushes";
import { runner } from "./runner.testHelper";
import { footfallsIn, sampleRoot, toWorld, travelTable } from "./sampling";

vi.mock(
  "../field/surface",
  (): Pick<typeof import("../field/surface"), "isOnDirt"> => ({ isOnDirt: vi.fn() }),
);
vi.mock(
  "../motion/reach",
  (): Pick<typeof import("../motion/reach"), "solePoint"> => ({ solePoint: vi.fn() }),
);
vi.mock(
  "./sampling",
  (): Pick<
    typeof import("./sampling"),
    "sampleRoot" | "travelTable" | "footfallsIn" | "bodyAt" | "toWorld"
  > => ({
    sampleRoot: vi.fn(),
    travelTable: vi.fn(),
    footfallsIn: vi.fn(),
    bodyAt: vi.fn(),
    toWorld: vi.fn(),
  }),
);

const path = () => {
  const track = runner([0, 0]);
  track.path = [0, 1, 2].map((t) => ({ t, at: [2 * t, 0] }));
  track.movement = {
    heightCm: 183,
    massKg: 100,
    stepSeconds: 0.02,
    run: [],
    slide: [],
    field: [],
    throw: [],
  };
  return track;
};
const accelerate = (a: number) =>
  vi.mocked(sampleRoot).mockImplementation((_track, t) => ({
    at: [(a * t * t) / 2, 0],
    travelled: 2 * t,
    speed: 2,
    yaw: 0,
  }));
describe("a planted foot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(travelTable).mockReturnValue([0, 2, 4]);
    vi.mocked(footfallsIn).mockReturnValue([
      {
        from: 0,
        until: 2,
        falls: [
          { at: 1, contact: 0.4, side: "l" },
          { at: 2, contact: 0.5, side: "r" },
        ],
      },
    ]);
    vi.mocked(solePoint).mockReturnValue([0, 0, 0]);
    vi.mocked(toWorld).mockReturnValue([3, 0, 5]);
    vi.mocked(isOnDirt).mockReturnValue(false);
    accelerate(4);
  });

  it("spreads a whole step over contact time and reuses it across frames", () => {
    const track = path();
    const pushes = footPushes(track);
    expect(pushes).toHaveLength(1);
    const [push] = pushes;
    expect(push).toMatchObject({ side: "l", kg: 100, at: [3, 5], lands: 0.5, lifts: 0.7 });
    expect(push.load * 0.2).toBeCloseTo(100 * 9.81 * 0.5, 8);
    expect(push.force[0] * 0.2).toBeCloseTo(-200, 8);
    expect(footPushes(track)).toBe(pushes);
    expect(footfallsIn).toHaveBeenCalledTimes(1);
  });

  it.each([
    [true, 0.75],
    [false, 0.95],
  ] as const)("limits braking on dirt=%s to the available friction", (dirt, grip) => {
    vi.mocked(isOnDirt).mockReturnValue(dirt);
    accelerate(-18);
    const [push] = footPushes(path());
    expect(push.force[0] / push.load).toBeCloseTo(grip, 10);
    expect(isOnDirt).toHaveBeenCalledWith([3, 5]);
  });

  it("does not divide by a clipped step at the start or end", () => {
    vi.mocked(footfallsIn).mockReturnValue([
      {
        from: 0,
        until: 1,
        falls: [
          { at: 0, contact: 0.01, side: "l" },
          { at: 4, contact: 1, side: "r" },
          { at: 5, contact: 1, side: "l" },
        ],
      },
    ]);
    expect(footPushes(path())).toEqual([]);
    expect(solePoint).not.toHaveBeenCalled();
  });
});
