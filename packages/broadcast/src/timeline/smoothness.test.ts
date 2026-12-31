import { sampleMotion } from "@blipit/scene3d/motion";
import { REST_SKELETON } from "@blipit/scene3d/motion/skeleton";
import { solveTorso } from "@blipit/scene3d/motion/solver";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { ActorDraft } from "./actorDraft";

const FRAME = 1 / 60;
const DEG = Math.PI / 180;
const runner = (yaw = 0): ActorDraft =>
  new ActorDraft(
    {
      role: "SS",
      team: 0,
      playerId: null,
      side: "R",
      at: [0, -30],
      yaw,
      equipment: { glove: "field", head: "cap" },
      idle: "stand",
    },
    { height: 1, heavy: 0, lean: 0, power: 0 },
  );

/** How far the chest is out to the left of the hips, metres. */
const leaning = (track: ActorTrack, t: number): number => {
  const { pose } = sampleActor(track, t);
  return solveTorso(pose, REST_SKELETON).chestOrigin[0] - pose.pelvis[0];
};

describe("a steady run", () => {
  it.each([3, 4, 5, 6.5, 8])("carries the hips without a jolt at %d m/s", (speed) => {
    let last: number | null = null;
    let falling: number | null = null;
    for (let t = 1; t < 2.5; t += FRAME) {
      const { pelvis } = sampleMotion(speed < 5 ? "jog" : "run", t, {
        side: "R",
        speed,
        travelled: speed * t,
      });
      const now: number | null = last === null ? null : (pelvis[1] - last) / FRAME;
      // The hips used to drop two metres a second faster from one frame to the next.
      if (now !== null && falling !== null) expect(Math.abs(now - falling)).toBeLessThan(1.2);
      falling = now;
      last = pelvis[1];
    }
  });
});

describe("leaning", () => {
  it("goes into a turn", () => {
    for (const side of [1, -1]) {
      const draft = runner(Math.PI);
      draft.go({
        t0: 0,
        t1: 6,
        via: [
          [0, -48],
          [18 * side, -48],
        ],
      });
      let most = 0;
      for (let t = 1; t < 5; t += 0.05) {
        const out = leaning(draft.track, t);
        if (Math.abs(out) > Math.abs(most)) most = out;
      }
      // Facing the outfield, positive x is on the right.
      expect(most * -side).toBeGreaterThan(0.03);
    }
  });

  it("has nothing to do with which way someone faces", () => {
    const [straight, turning] = [runner(), runner()];
    for (const draft of [straight, turning])
      draft.go({ t0: 0, t1: 4, via: [[0, -12]], carry: true });
    turning.track.path = turning.track.path.map((key) => ({ ...key, yaw: key.t * 1.5 }));
    for (let t = 1; t < 3; t += 0.05)
      expect(Math.abs(leaning(turning.track, t) - leaning(straight.track, t))).toBeLessThan(0.001);
  });
});

it("someone who has to turn round goes one way round, not back and forth", () => {
  for (const off of [-3.1, -2.4, 2.4, 3.1]) {
    const draft = runner(Math.PI + off);
    // Round the back of a bend, so that the way ahead itself turns past half a circle.
    draft.go({
      t0: 0,
      t1: 3.2,
      via: [
        [0, -42],
        [9 * Math.sign(off), -44],
      ],
    });
    const { path } = draft.track;
    const steps = path.slice(1).map((key, i) => (key.yaw ?? 0) - (path[i].yaw ?? 0));
    for (const step of steps) expect(Math.abs(step)).toBeLessThan(2);
    const back = steps.filter((step) => step * Math.sign(steps.find((s) => Math.abs(s) > 0.05)!) < -0.35); // prettier-ignore
    expect(back).toEqual([]);
  }
});
