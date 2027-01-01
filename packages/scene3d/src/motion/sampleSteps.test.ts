import { expect, it } from "vitest";

import { planMotionSteps, stepContacts } from "./sample";

it("plans a straight run across the requested part of the route, with one contact length per step", () => {
  const falls = planMotionSteps("run", (t) => 6 * t, { t0: 1, t1: 3 });
  expect(falls.length).toBeGreaterThan(3);
  expect(falls[0].at).toBe(6);
  expect(falls.at(-1)!.at).toBe(18);
  const contacts = stepContacts("run", falls);
  expect(contacts).toHaveLength(falls.length);
  for (const [i, fall] of falls.entries()) {
    expect(fall.speed).toBeCloseTo(6, 8);
    expect(contacts[i]).toBeGreaterThan(0);
    if (i > 0) expect(fall.at).toBeGreaterThan(falls[i - 1].at);
  }
  expect(stepContacts("stand", falls)).toEqual([]);
  expect(planMotionSteps("stand", (t) => 6 * t, { t0: 1, t1: 3 })).toEqual([]);
});
