import { distance, fenceDistance } from "@blipit/scene3d/field/geometry";
import { sampleMotion } from "@blipit/scene3d/motion";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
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

const dropped = (): PlayScript[] =>
  scripts.filter(({ event }) => "result" in event && event.result === "reached_on_error");
const enough = (): boolean =>
  dropped().length > 0 && scripts.filter((script) => doing(script, ASKS).length > 0).length >= 4;

beforeAll(async () => {
  // Rare, and the engine's next version plays every game differently: on until there are enough.
  for (let seed = 5; seed < 65 && !enough(); seed++) {
    const game = startEngineGame(seed);
    const all = new Map<number, PlayEvent>();
    game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
    for (const event of all.values()) {
      await takeTurn();
      if (event.kind === "pitch" && event.outcome === "in_play")
        scripts.push(buildPlayScript(event, { stage: null, pacing: "realistic" }));
    }
  }
}, 240_000);

it("has the one who left it ask, and the other answer, each on camera", () => {
  const mixUps = scripts.filter((script) => doing(script, ASKS).length > 0);
  expect(mixUps.length).toBeGreaterThanOrEqual(4);
  // Two fielders after the same fly that nobody catches is rare.
  expect(mixUps.length).toBeLessThan(scripts.length / 12);
  for (const script of mixUps) {
    const [asks] = doing(script, ASKS);
    const [answers] = doing(script, OWNS);
    const onAir = (t: number) => script.shots.filter((shot) => shot.t <= t).at(-1)?.subject;
    expect(asks.t0).toBeGreaterThan(script.revealAt);
    expect(onAir(asks.t0 + 0.7)).toBe(asks.actor.role);
    expect(answers.t0).toBeGreaterThan(asks.t0 + 1);
    expect(onAir(answers.t0 + 0.7)).toBe(answers.actor.role);
    expect(answers.t0 + 2.4).toBeLessThan(script.duration);
    // Whoever picked the ball up is the one who owns up to it.
    const first = script.ball.find(({ kind, t0 }) => kind === "held" && t0 > script.thrownAt!);
    expect(first?.kind === "held" && first.by).toBe(answers.actor.role);
  }
});

it("leaves room for their hands, and shows both from the front", () => {
  for (const script of scripts) {
    const [asks] = doing(script, ASKS);
    const [answers] = doing(script, OWNS);
    if (!asks) continue;
    const at = (actor: typeof asks.actor, t: number) => sampleActor(actor, t)!.root;
    for (const t of [asks.t0 + 1, answers.t0 + 1])
      expect(distance(at(asks.actor, t).at, at(answers.actor, t).at)).toBeGreaterThan(2);
    for (const { actor, t0 } of [asks, answers]) {
      const { at: here, yaw } = at(actor, t0 + 0.7);
      // Reported in review: a hand went into the wall.
      const wall = fenceDistance(Math.atan2(here[0], -here[1]));
      expect(wall - Math.hypot(...here)).toBeGreaterThan(1.1);
      const home = Math.atan2(-here[0], -here[1]);
      expect(Math.cos(yaw - home)).toBeGreaterThan(Math.cos((70 * Math.PI) / 180));
    }
  }
});

it("never happens on a ball that somebody caught, or dropped", () => {
  // Reported in review: a fielder showed up the teammate who had it fall out of the glove.
  expect(dropped().length).toBeGreaterThan(0);
  for (const script of scripts) {
    const { event } = script;
    if (event.kind !== "pitch" || !/fly|line_out|pop|error/.test(event.result ?? "")) continue;
    expect(doing(script, ASKS)).toEqual([]);
  }
});

it("lays the palm on the chest", () => {
  const { palmR } = sampleMotion(OWNS, 0.75, { side: "R" });
  expect(palmR[2]).toBeLessThan(-0.6);
});
