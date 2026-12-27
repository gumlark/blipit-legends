import { FIRST } from "@blipit/scene3d/field/geometry";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { handPoint, sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { makeNewEngineTeams, startNewEngineGame } from "@test/helpers/newEngine";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { distance, label, segmentAt } from "./games.testHelper";

const hipsAt = (track: ActorTrack, t: number) => {
  const { pose, root, scale } = sampleActor(track, t);
  return toWorld(root, scale, pose.pelvis);
};

// The bag is a rotated 18-inch square with FIRST at its outside corner.
const HALF = 0.2286;
const MIDDLE = FIRST[0] - HALF * Math.SQRT2;

/** Verify the pose at the end of the actual flight, including any blend or reach. */
const checkStretches = (script: PlayScript, hand: "L" | "R"): number => {
  const { actors, ball } = script;
  const first = actors.find(({ role }) => role === "1B")!;
  const batter = actors.find(({ role }) => role === "batter")!;
  let caught = 0;
  for (const [i, span] of ball.entries()) {
    const next = ball[i + 1];
    if (span.kind !== "flight" || next?.kind !== "held" || next.by !== "1B") continue;
    const t = span.t1;
    if (segmentAt(first, t).motion !== "field_stretch_first") continue;
    caught++;
    const where = label(script, "1B", t);
    expect(first.throws, where).toBe(hand);
    const { pose, root, scale } = sampleActor(first, t);
    const back = solePoint(pose, hand === "L" ? "l" : "r");
    const [x, y, z] = toWorld(root, scale, back);
    const across = (x - MIDDLE - (z - FIRST[1])) / Math.SQRT2;
    const gap = (MIDDLE - x + FIRST[1] - z) / Math.SQRT2 - HALF;
    // The ball of the foot sits just outside the infield edge, below the top of the bag.
    expect(Math.abs(across), where).toBeLessThan(HALF);
    expect(y, where).toBeGreaterThanOrEqual(0);
    expect(y, where).toBeLessThan(0.064);
    expect(gap, where).toBeGreaterThanOrEqual(0);
    expect(gap, where).toBeLessThan(0.05);
    expect(distance(handPoint(first, t, "glove"), span.to), where).toBeLessThan(0.05);
    for (let time = t - 0.5; time < t + 1; time += 1 / 30)
      expect(distance(hipsAt(first, time), hipsAt(batter, time)), where).toBeGreaterThan(0.6);
  }
  return caught;
};

it.each(["L", "R"] as const)(
  "keeps the back cleat against first on stretches (throws %s)",
  (hand) => {
    const teams = makeNewEngineTeams();
    for (const team of teams.playerOverrides)
      for (const player of Object.values(team))
        if (player.position === "1B") player.throwingHand = hand;
    const game = startNewEngineGame(1, teams);
    let caught = 0;
    let last = 0;
    game.playOut(() => {
      for (const event of game.events()) {
        if (event.seq <= last) continue;
        last = event.seq;
        if (event.kind !== "pitch" || !event.recorded?.track || event.outcome !== "in_play")
          continue;
        const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
        caught += checkStretches(script, hand);
      }
    });
    expect(caught).toBeGreaterThan(2);
  },
);
