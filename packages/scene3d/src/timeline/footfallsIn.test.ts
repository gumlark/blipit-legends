import { beforeEach, expect, it, vi } from "vitest";

import { planMotionSteps, stepContacts } from "../motion";
import { runner } from "./runner.testHelper";
import { footfallsIn } from "./sampling";

vi.mock(
  "../motion",
  (): Pick<typeof import("../motion"), "planMotionSteps" | "stepContacts"> => ({
    planMotionSteps: vi.fn(),
    stepContacts: vi.fn(),
  }),
);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(planMotionSteps).mockReturnValue([
    { at: 0.2, speed: 4, push: 0 },
    { at: 1.3, speed: 5, push: 1 },
    { at: 2.5, speed: 6, push: 1 },
  ]);
  vi.mocked(stepContacts).mockReturnValue([0.41, 0.45, 0.49]);
});

it.each([
  ["R", "l", "r"],
  ["L", "r", "l"],
] as const)(
  "counts a continuous jog and run once and maps every contact for a %s-handed player",
  (side, even, odd) => {
    const track = runner([0, 0]);
    const first = { ...track.segments[0], motion: "jog" as const, params: { side }, t1: 2 };
    track.segments = [
      first,
      { ...first, motion: "run", t0: 2, t1: 4 },
      { ...first, motion: "stand", t0: 4, t1: 5 },
    ];
    const steps = footfallsIn(track);
    expect(steps).toEqual([
      {
        from: 0,
        until: 4,
        falls: [
          { at: 0.2, contact: 0.41, side: even },
          { at: 1.3, contact: 0.45, side: odd },
          { at: 2.5, contact: 0.49, side: even },
        ],
      },
    ]);
    expect(planMotionSteps).toHaveBeenCalledExactlyOnceWith(
      "jog",
      expect.any(Function),
      expect.objectContaining({ t0: 0, t1: 4 }),
    );
    expect(stepContacts).toHaveBeenCalledExactlyOnceWith(
      "jog",
      vi.mocked(planMotionSteps).mock.results[0].value,
    );
    expect(footfallsIn(track)).toEqual(steps);
    expect(planMotionSteps).toHaveBeenCalledOnce();
  },
);

it("separates two walks across a rest, ignoring the stationary segment", () => {
  const track = runner([0, 0]);
  const first = { ...track.segments[0], motion: "walk" as const, t1: 1 };
  track.segments = [first, { ...first, motion: "stand", t0: 1, t1: 3 }, { ...first, t0: 3, t1: 4 }];
  expect(footfallsIn(track).map(({ from, until }) => [from, until])).toEqual([
    [0, 1],
    [3, 4],
  ]);
  expect(planMotionSteps).toHaveBeenCalledTimes(2);
});
