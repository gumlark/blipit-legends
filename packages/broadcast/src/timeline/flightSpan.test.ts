import { comingDown } from "@blipit/scene3d/renderer/scene/comingDown";
import { flight, flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { flightSpanAt } from "@blipit/scene3d/timeline/flightSpan";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { withBenchCall } from "./benchCalls";
import { directContact } from "./direction";
import { withFieldCalls } from "./fieldCalls";
import { legsThrough } from "./recordedBall";
import { ScriptDraft } from "./scriptDraft";

const hit = flight(1, 6, [0, 1, 0], [0, 1.5, -102]);
const spin = [160, 0, 0] as const;
const sampled = legsThrough(
  Array.from({ length: 51 }, (_, i) => {
    const t = 1 + i / 10;
    return { t, at: flightPosition(hit, t), spin };
  }),
);

const highFly = (legs: BallSegment[]) => {
  const before = { ...makeMatchupState(), gameInstanceId: "flight" };
  const event = {
    kind: "pitch",
    seq: 1,
    before,
    battingTeam: 0,
    outcome: "in_play",
    contact: "deep_fly",
    result: "fly_out",
    moves: [{ from: 1, to: 2 }],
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
  draft.add({
    role: "runner_2",
    team: 0,
    playerId: "runner",
    at: [0, -39],
    yaw: 0,
    side: "R",
    idle: "runner_tag",
    equipment: { glove: "none", head: "helmet" },
  });
  draft.hit = { toward: "center", fielder: "CF" };
  draft.revealAt = 6;
  draft.sound(1, "bat_solid", hit.from);
  draft.fly(flight(0.6, 1, [-0.4, 1.8, -16], hit.from), ...legs);
  draft.hold(6, "CF", "glove");
  directContact(draft, event, { contactAt: 1, vary: cosmeticFor("fly"), pacing: "realistic" });
  return withBenchCall(withFieldCalls(draft.finish(event, 8)));
};

it("keeps the tag-up shots and field and bench calls on a five-second sampled fly", () => {
  const whole = highFly([hit]);
  const replay = highFly(sampled);
  expect(replay.shots).toEqual(whole.shots);
  expect(replay.shots).toContainEqual({ kind: "runner", subject: "runner_2", t: 2.8 });
  expect(replay.shots).toContainEqual({ kind: "runner", subject: "runner_2", t: 6.3 });
  expect(replay.cues).toEqual(whole.cues);
  expect(replay.cues).toContainEqual(expect.objectContaining({ kind: "player", call: "mine" }));
  expect(replay.cues).toContainEqual(expect.objectContaining({ kind: "bench", line: "hands" }));
});

it("looks through sample boundaries to the seats only after the ball clears the wall", () => {
  const dead: BallSegment = { kind: "dead", t0: 6, t1: 7, at: hit.to };
  const play = { ball: [...sampled, dead], revealAt: 4 };
  expect(comingDown(play, 3.99)).toBeNull();
  expect(comingDown(play, 4)).toEqual({ at: hit.to, seconds: 2 });
  expect(comingDown(play, 6)).toBeNull();
  expect(flightSpanAt(play.ball, 4)).toMatchObject({ t0: 1, t1: 6, to: hit.to });
});

it.each([0.0368, 2.5])("ends the first arc at an impact %.4f m up", (height) => {
  const [first, back] = legsThrough([
    { t: 0, at: [0, 1, 0], spin },
    { t: 1, at: [0, height, -20], spin: [100, 2, 0] },
    { t: 2, at: [0, 1, -14], spin: [100, 2, 0] },
  ]);
  const ball: BallSegment[] = [first, back, { kind: "dead", t0: 2, t1: 3, at: back.to }];
  expect(flightSpanAt(ball, 0.5)).toMatchObject({ t1: 1, to: first.to });
  expect(flightSpanAt(ball, 1)).toMatchObject({ t0: 1, t1: 2, to: back.to });
  expect(comingDown({ ball, revealAt: 0 }, 0.5)).toBeNull();
});
