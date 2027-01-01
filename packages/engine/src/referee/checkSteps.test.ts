import { expect, it, vi } from "vitest";

import type { Bag, GroundSpot, RunnerNow } from "../contract";
import { BAG_AT, type BatPhysics, LEG, runnerSpot, shoeTouch } from "../physics";
import { type Arrival, checkSteps, type FieldClock } from "./timing";

vi.mock(
  "../physics",
  () =>
    ({
      BAG_AT: { 1: [19, -19], 2: [0, -38], 3: [-19, -19], 4: [0, 0] },
      LEG: 27.432,
      runnerSpot: vi.fn<typeof runnerSpot>(),
      shoeTouch: vi.fn<typeof shoeTouch>(),
    }) satisfies Pick<typeof import("../physics"), "BAG_AT" | "LEG" | "runnerSpot" | "shoeTouch">,
);

const advancing = (id: string, from: RunnerNow["from"]): RunnerNow => ({
  id,
  from,
  touched: from,
  along: (from + 1) * LEG,
  pace: 7,
  speed: 8,
  starts: 0,
  mustReturn: false,
  done: null,
});

it.each(["lead runner", "batter"])(
  "resolves four concurrent steps independently when checking the %s first",
  (first) => {
    const physics: BatPhysics = { sweepSphereCapsule: vi.fn<BatPhysics["sweepSphereCapsule"]>() };
    const batter = advancing("B", 0);
    const toSecond = advancing("R1", 1);
    const toThird = advancing("R2", 2);
    const scoring = advancing("R3", 3);
    const arrivals: Arrival[] = [
      { runner: scoring, bag: 4, when: 0.75, returning: false },
      { runner: toThird, bag: 3, when: 0.5, returning: false },
      { runner: toSecond, bag: 2, when: 0.5, returning: false },
      { runner: batter, bag: 1, when: 0.25, returning: false },
    ];

    // The two middle runners stepped sideways. One regains the bag, one misses.
    const starts: Record<Bag, GroundSpot> = {
      1: [18.9, -18.9],
      2: [0.4, -37.9],
      3: [-19.5, -19.1],
      4: [-0.1, -0.1],
    };
    const ends = [BAG_AT[1], BAG_AT[2], [-19.6, -19], BAG_AT[4]] as const;
    vi.mocked(runnerSpot).mockImplementation((runner) => ends[runner.from]);
    const hits: Record<Bag, number | undefined> = { 1: 0.5, 2: 0.25, 3: undefined, 4: 0.5 };
    const swept = new Set<Bag>();
    vi.mocked(shoeTouch).mockImplementation((_, bag, start, end) => {
      expect(end).toEqual(ends[bag - 1]);
      if (start[0] === end[0] && start[1] === end[1]) return bag === 3 ? undefined : 0;
      expect(start).toEqual(starts[bag]);
      swept.add(bag);
      return hits[bag];
    });

    // Vary the order of the checks independently from the queued arrivals.
    const clock: FieldClock = { previous: new Map(), starts: new Map(), possession: 0, arrivals };
    for (const { runner, bag } of first === "batter" ? [...arrivals].reverse() : arrivals) {
      clock.starts.set(runner, {
        along: runner.along - 0.1,
        spot: starts[bag],
        pace: runner.pace,
        protected: false,
        offset: runner === toSecond || runner === toThird,
      });
    }

    checkSteps(clock, physics);

    const arrival = (runner: RunnerNow) => clock.arrivals.find((a) => a.runner === runner);
    expect(swept).toEqual(new Set([1, 2, 3, 4]));
    expect(clock.arrivals).toHaveLength(3);
    expect(arrival(toThird)).toBeUndefined();
    expect(toThird.pace).toBe(0);
    // One quarter of a stride that occupied half the tick.
    expect(arrival(toSecond)).toMatchObject({ bag: 2, when: 0.125, movingUntil: 0.5 });
    expect(clock.unprotected?.size ?? 0).toBe(0);
    // Straight strides keep their planned time once the shoe confirms contact.
    expect(arrival(batter)).toMatchObject({ bag: 1, when: 0.25 });
    expect(arrival(scoring)).toMatchObject({ bag: 4, when: 0.75 });
    expect([batter.pace, toSecond.pace, scoring.pace]).toEqual([7, 7, 7]);
  },
);
