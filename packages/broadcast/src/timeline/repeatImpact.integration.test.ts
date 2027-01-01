import { handPoint, sampleActor, sampleBall, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayScript } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { ActorDraft } from "./actorDraft";
import { collide } from "./collide";

it("keeps the first recovery in place when another shove follows two tenths later", () => {
  const cf = new ActorDraft(
    {
      role: "CF",
      team: 1,
      playerId: "cf",
      side: "R",
      equipment: { head: "cap", glove: "field" },
      at: [0, -80],
      yaw: 0,
      idle: "stand",
    },
    { height: 1, heavy: 0, lean: 0, power: 0 },
  );
  cf.track.path.push({ t: 10, at: [0, -80], yaw: 0 });
  const track = {
    every: 5,
    from: 0,
    who: ["cf"],
    rows: Array.from({ length: 101 }, (_, i) => [
      Math.min(100, Math.max(0, i - 10) * 20),
      -8000,
      0,
      120,
      -8000,
    ]),
  };
  const fall = {
    type: "fell",
    n: 1,
    pitchNo: 1,
    tick: 50,
    stands: 160,
    who: "cf",
    by: "lf",
    push: [5, 0],
  } as const;
  collide(
    { actors: new Map([["CF", cf]]) },
    {
      track,
      steps: [fall, { ...fall, n: 2, tick: 170, stands: 280, by: "rf", push: [-4, 1] }],
    },
    0,
  );
  expect(cf.track.knockedDown).toMatchObject([
    { t: 1, until: 3.2, push: [5, 0] },
    { t: 3.4, until: 5.6, push: [-4, 1] },
  ]);
  const script: PlayScript = {
    event: { kind: "pitch", seq: 1, battingTeam: 0 },
    duration: 10,
    revealAt: 6,
    significance: 0,
    highlight: [1, 6],
    actors: [cf.track],
    ball: [{ kind: "held", by: "CF", hand: "glove", t0: 0, t1: 10 }],
    spareBalls: [],
    cues: [],
    shots: [],
    hit: null,
  };
  // Seek backwards too. The second fall cannot replace the first one.
  for (const t of [1.8, 4.2, 1.8]) {
    expect(sampleActor(cf.track, t).pose.pelvis[1]).toBeLessThan(0.4);
    expect(sampleBall(script, t)).toEqual(handPoint(cf.track, t, "glove"));
  }
  expect(sampleActor(cf.track, 6.1).pose.pelvis[1]).toBeGreaterThan(0.75);
  for (const t of [3.1, 3.2, 3.3, 3.4, 5.6]) {
    expect(sampleRoot(cf.track, t).at[0]).toBeCloseTo(1, 6);
  }
});
