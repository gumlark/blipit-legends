import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";

/*
 * Reported: a ball fell between two fielders who were both going for it, and neither of them
 * showed anything.
 */

const ASKS = "field_shrug";
const OWNS = "field_my_bad";
const scripts: PlayScript[] = [];
const doing = (script: PlayScript, motion: string) =>
  script.actors.flatMap((actor) =>
    actor.segments.filter((one) => one.motion === motion).map(({ t0 }) => ({ actor, t0 })),
  );

beforeAll(async () => {
  for (const seed of [5, 10, 12]) {
    const game = startEngineGame(seed);
    const all = new Map<number, PlayEvent>();
    game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
    for (const event of all.values()) {
      await takeTurn();
      if (event.kind === "pitch" && event.outcome === "in_play")
        scripts.push(buildPlayScript(event, { stage: null, pacing: "realistic" }));
    }
  }
}, 120_000);

it("has the one who pulled up ask, and the other answer, on camera", () => {
  const mixUps = scripts.filter((script) => doing(script, ASKS).length > 0);
  expect(mixUps.length).toBeGreaterThanOrEqual(4);
  // Two fielders after the same fly that nobody catches is rare.
  expect(mixUps.length).toBeLessThan(scripts.length / 12);
  for (const script of mixUps) {
    const [asks] = doing(script, ASKS);
    const [answers] = doing(script, OWNS);
    expect(asks.t0).toBeGreaterThan(script.revealAt);
    expect(script.shots.some(({ t, subject }) => subject === asks.actor.role && t <= asks.t0)).toBe(
      true,
    );
    if (!answers) continue;
    expect(answers.t0).toBeGreaterThan(asks.t0 + 1);
    expect(answers.actor.role).not.toBe(asks.actor.role);
    // Whoever picked the ball up is the one who owns up to it.
    const first = script.ball.find(({ kind, t0 }) => kind === "held" && t0 > script.thrownAt!);
    expect(first?.kind === "held" && first.by).toBe(answers.actor.role);
  }
});

it("never happens on a ball that somebody caught", () => {
  for (const script of scripts) {
    const { event } = script;
    if (event.kind !== "pitch" || !/fly|line_out|pop/.test(event.result ?? "")) continue;
    expect(doing(script, ASKS)).toEqual([]);
  }
});
