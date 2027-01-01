import { flyInto } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";

import { STRUCK_BALL } from "./impact";
import { closedAfter, GLOVES, inFront, READY, wornBy } from "./pocket";

beforeAll(() => R.init());

it.each(["fielder", "first", "catcher"] as const)(
  "transmits less movement through the heavier arm with the same %s glove in Rapier",
  (kind) => {
    const glove = GLOVES[kind];
    const give = (weightKg: number) => {
      const hit = flyInto(
        R,
        STRUCK_BALL,
        {
          position: { x: 0, y: 0, z: -inFront(glove) },
          velocity: { x: 0, y: 0, z: 34 },
          spin: { x: 0, y: 0, z: 0 },
        },
        wornBy(glove, { heightCm: 183, weightKg }),
        closedAfter(READY),
      );
      const close = hit?.way.at(-1);
      if (!close) throw Error("Missing palm at closure");
      return close.pouch.position.z;
    };
    const middle = give(84);
    const light = give(69);
    const heavy = give(112);
    expect(heavy).toBeGreaterThan(0);
    expect(light).toBeGreaterThan(middle);
    expect(middle).toBeGreaterThan(heavy);
    expect(give(84)).toBe(middle);
  },
);
