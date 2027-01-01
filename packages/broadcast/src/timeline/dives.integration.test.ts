import { solePoint } from "@blipit/scene3d/motion/reach";
import { getMotionInfo } from "@blipit/scene3d/motion/sample";
import { legBends } from "@blipit/scene3d/motion/testProbe";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";

/** Both catch the ball at the same moment. */
const DIVES = new Set<MotionName>(["field_dive", "field_layout"]);
const SIDES = ["l", "r"] as const;
const { markers } = getMotionInfo("field_dive");

/** The plays with a dive in them, caught and missed. */
const SAVED = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../../../src/test/plays/dives.json"), "utf8"),
) as PlayEvent[];

it("lets no foot jump or turn too far from the catch until the fielder gets up", () => {
  const dives: { id: string; track: ActorTrack; t0: number }[] = [];
  for (const event of SAVED) {
    const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
    for (const track of script.actors)
      for (const { motion, t0, offset } of track.segments)
        if (DIVES.has(motion))
          dives.push({ id: `#${event.seq} ${track.role}`, track, t0: t0 - offset });
  }
  expect(dives.length).toBeGreaterThan(2);
  for (const { id, track, t0 } of dives) {
    const caught = t0 + markers.catch!;
    for (const side of SIDES) {
      const toeAt = (t: number) => {
        const { pose, root, scale } = sampleActor(track, t);
        return toWorld(root, scale, solePoint(pose, side));
      };
      let was = toeAt(caught - 0.1);
      for (let t = caught - 0.1 + 1 / 240; t < caught + 0.7; t += 1 / 240) {
        const now = toeAt(t);
        const moved = Math.hypot(...now.map((v, i) => v - was[i]));
        // Fourteen metres a second: quicker than any foot in a dive.
        expect(moved, `${id} ${side} at ${(t - t0).toFixed(2)}`).toBeLessThan(0.06);
        was = now;
        if (t < caught + 0.05) continue;
        const { ankle, footTwist, footTilt } = legBends(sampleActor(track, t).pose, side);
        for (const turned of [ankle, footTwist, footTilt])
          expect(Math.abs(turned), `${id} ${side} at ${(t - t0).toFixed(2)}`).toBeLessThan(45);
      }
    }
  }
});
