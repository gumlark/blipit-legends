import { distance, fenceDistance } from "@blipit/scene3d/field/geometry";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";
import { recordedPlay } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";

/*
 * Reported: a ball fell between two fielders who were both going for it, and neither of them
 * showed anything. Four such balls are saved, and one that a fielder dropped. One more comes from a
 * game played now.
 */

/** The game to look for one in, and how many after it. There is about one in every five games. */
const FIRST = 12;
const GAMES = 20;

const ASKS = "field_shrug";
const OWNS = "field_my_bad";
const scripts: PlayScript[] = [];
const doing = (script: PlayScript, motion: string) =>
  script.actors.flatMap((actor) =>
    actor.segments.filter((one) => one.motion === motion).map(({ t0 }) => ({ actor, t0 })),
  );

/** A ball in the air that fell in is all it can be. */
const fellIn = (event: PlayEvent): boolean =>
  event.kind === "pitch" && event.result === "single" && /pop_up|fly/.test(event.contact ?? "");
let live: PlayScript[] = [];

beforeAll(async () => {
  for (const event of await recordedPlay("mix-ups"))
    scripts.push(buildPlayScript(event, { stage: null, pacing: "realistic" }));
});
// One game a step, because the limit on a step also has to hold on slow machines.
for (let seed = FIRST; seed < FIRST + GAMES; seed++)
  beforeAll(async () => {
    if (live.length) return;
    const played = (await playEngineGame(seed)).filter(fellIn);
    live = played
      .map((event) => buildPlayScript(event, { stage: null, pacing: "realistic" }))
      .filter((script) => doing(script, ASKS).length > 0);
    scripts.push(...live);
  });

it("is looked at in a game played now, not only in saved plays", () => {
  expect(live.length).toBeGreaterThan(0);
});

it("has the one who left it ask, and the other answer, each on camera", () => {
  const mixUps = scripts.filter((script) => doing(script, ASKS).length > 0);
  expect(mixUps.length).toBeGreaterThanOrEqual(4);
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

it("never happens on a ball that somebody dropped", () => {
  // Reported in review: a fielder showed up the teammate who had it fall out of the glove.
  const dropped = scripts.filter(
    ({ event }) => "result" in event && event.result === "reached_on_error",
  );
  expect(dropped.length).toBeGreaterThan(0);
  expect(dropped.flatMap((script) => doing(script, ASKS))).toEqual([]);
});
