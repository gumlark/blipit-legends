import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import type { Stage } from "../timeline/stage";
import { stageAfter } from "../timeline/stage";
import { label } from "./games.testHelper";

let scripts: PlayScript[] = [];
beforeAll(async () => {
  let stage: Stage | null = null;
  scripts = (await playEngineGame(3)).map((event: PlayEvent) => {
    const script = buildPlayScript(event, { stage, pacing: "realistic" });
    stage = stageAfter(script);
    return script;
  });
}, 300_000);

/** Asked: "Make sure the hand grip is proper for all pitch types." */
it("holds the ball for the pitch that comes, until it is gone", () => {
  const seen = new Map<string, number>();
  let steals = 0;
  for (const script of scripts) {
    const { event, ball, actors } = script;
    if ((event.kind !== "pitch" && event.kind !== "steal") || !event.recorded) continue;
    const kind = event.recorded.flight.kind;
    const pitcher = actors.find(({ role }) => role === "P")!;
    const n = ball.findIndex(
      (s, i) => s.kind === "held" && s.grip && ball[i + 1]?.kind === "flight",
    );
    const held = ball[n];
    const where = label(script, kind, held?.t1 ?? 0);
    expect(held, where).toMatchObject({ by: "P", hand: "throwing", grip: kind });
    // From the glove to the release, and a moment after it while the fingers open.
    for (const t of [held.t0 + 0.1, (held.t0 + held.t1) / 2, held.t1 - 0.01, held.t1 + 0.05])
      expect(sampleActor(pitcher, t).grip, where).toBe(kind);
    // It comes out of the glove that way: nothing turns in the open hand.
    expect(ball[n - 1]?.kind === "held" && ball[n - 1], where).toMatchObject({ hand: "glove" });
    seen.set(kind, (seen.get(kind) ?? 0) + 1);
    if (event.kind === "steal" && kind !== "fastball") steals++;
  }
  expect(steals, "steals on another pitch than a fastball").toBeGreaterThan(0);
  expect(seen.size, [...seen].join(" ")).toBeGreaterThan(3);
});

it("throws every other ball with the usual grip", () => {
  for (const { actors, event } of scripts)
    for (const { role, ballInHand = [] } of actors)
      for (const [, , grip] of ballInHand)
        if (grip) expect([role, event.kind === "pitch" || event.kind === "steal"]).toEqual(["P", true]); // prettier-ignore
});
