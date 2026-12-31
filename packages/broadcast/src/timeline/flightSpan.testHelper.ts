import { FIRST, SECOND } from "@blipit/scene3d/field/geometry";
import { flight, flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import { makeMatchupState } from "@test/helpers/broadcast";

import { withBenchCall } from "./benchCalls";
import { directContact } from "./direction";
import { withFieldCalls } from "./fieldCalls";
import { legsThrough } from "./recordedBall";
import { ScriptDraft } from "./scriptDraft";

export const hit = flight(1, 6, [0, 1, 0], [0, 1.5, -102]);
const spin = [160, 0, 0] as const;
export const sampled = legsThrough(
  Array.from({ length: 51 }, (_, i) => {
    const t = 1 + i / 10;
    return { t, at: flightPosition(hit, t), spin };
  }),
);

/** A high fly to centre with its shots and calls, the runner tagging or going on two out. */
export const highFly = (legs: BallSegment[], twoOuts = false) => {
  const before = { ...makeMatchupState(), gameInstanceId: "flight" };
  if (twoOuts) {
    before.outs = 2;
    before.baseLayout = [1, 0, 0];
    before.baseRunnerIds = ["runner", null, null];
  }
  const event = {
    kind: "pitch",
    seq: 1,
    before,
    battingTeam: 0,
    outcome: "in_play",
    contact: "deep_fly",
    result: "fly_out",
    moves: twoOuts ? [] : [{ from: 1, to: 2 }],
  } as PitchEvent;
  const draft = new ScriptDraft(before);
  draft.add({
    role: "CF",
    team: 1,
    playerId: "cf",
    at: [0, -102],
    yaw: 0,
    side: "R",
    idle: "field_ready",
    equipment: { glove: "field", head: "cap" },
  });
  const runner = draft.add({
    role: twoOuts ? "runner_1" : "runner_2",
    team: 0,
    playerId: "runner",
    at: twoOuts ? FIRST : [0, -39],
    yaw: 0,
    side: "R",
    idle: twoOuts ? "stand" : "runner_tag",
    equipment: { glove: "none", head: "helmet" },
  });
  if (twoOuts) runner.go({ t0: 1, t1: 5, via: [SECOND] });
  draft.hit = { toward: "center", fielder: "CF" };
  draft.revealAt = 6;
  draft.sound(1, "bat_solid", hit.from);
  draft.fly(flight(0.6, 1, [-0.4, 1.8, -16], hit.from), ...legs);
  draft.hold(6, "CF", "glove");
  directContact(draft, event, { contactAt: 1, vary: cosmeticFor("fly"), pacing: "realistic" });
  return withBenchCall(withFieldCalls(draft.finish(event, 8)));
};
