import { describe, expect, it } from "vitest";

import type { FielderNow, RunnerNow } from "../contract";
import { LEG } from "../physics";
import { advance, createGame } from "../steps";
import { testSetup } from "../testing";
import { keepUp, openSaved, type SavedGame, saveGame, startRunning } from "./index";

let checkpoint = startRunning(createGame(testSetup(12)));
while (checkpoint.game.phase.at !== "live")
  checkpoint = keepUp(checkpoint, advance(checkpoint.game, { until: "phase" }));

/** A saved game in the middle of a play, with a runner who has just gone into second. */
const live = () => {
  const saved: SavedGame = JSON.parse(JSON.stringify(saveGame(checkpoint)));
  if (saved.snapshot?.phase.at !== "live") throw Error("Expected a live play");
  const play = saved.snapshot.phase.play;
  const runner = play.runners[0]!;
  play.tick = 300;
  Object.assign(runner, { touched: 1, along: 2 * LEG - 1, pace: 7, sliding: true });
  runner.slide = {
    ...{ kind: "feet", bag: 2, way: 1, start: 290, phase: "enter", offset: 0.1, lateral: 0 },
    ...{ speed: 7, entry: 3, aim: 0.1, drag: 5, brace: 9 },
  };
  return { saved, play, runner, fielder: play.fielders[0]! };
};
const damaged = { ok: false, why: "damaged" };

describe("mid-play saves with physical movement", () => {
  it("refuses a runner whose place beside his line is damaged", () => {
    const { saved, runner } = live();
    runner.aside = { x: 0.2, z: 0, vx: 0, vz: 0 };
    expect(openSaved(saved).ok).toBe(true);
    Object.assign(runner.aside, { x: null });
    expect(openSaved(saved)).toEqual(damaged);
  });

  it("preserves the first glove and rejects malformed or expired deflections", () => {
    const { saved, play } = live();
    const startTick = play.tick - 1;
    const tip = { touchTick: startTick - 0.1, foul: false, tagged: [play.runners[0]!.id] };
    const path = {
      startTick,
      points: [
        [0, 0, 1, -36],
        [4, 1, 0, -36],
      ] as const,
      lands: 4,
      leaves: null,
    };
    play.ball = { mode: "batted", path, tip };
    const result = openSaved(saved);
    if (!result.ok) throw Error(result.why);
    expect(result.running.game.phase).toMatchObject({ at: "live", play: { ball: { tip } } });
    for (const patch of [{ touchTick: startTick + 0.1 }, { tagged: [null] }, { foul: 1 }]) {
      play.ball.tip = { ...tip, ...patch } as typeof tip;
      expect(openSaved(saved)).toEqual(damaged);
    }
    play.ball.tip = tip;
    path.lands = 1;
    expect(openSaved(saved)).toEqual(damaged);
  });
  it("allows valid landing and glove states and rejects incomplete ones", () => {
    const { saved, play, fielder } = live();
    const t = play.tick;
    const valid: Partial<FielderNow> = {
      tag: { runner: play.runners[0]!.id, offset: [0.1, 0.3, 0.2], since: t - 2 },
      skid: { kind: "slide", knees: t + 12, stand: t + 25 },
      pocket: { touchTick: t - 0.6, landing: t + 5, foul: false, tagged: [], grip: 3, shock: 2 },
    };
    Object.assign(fielder, valid);
    expect(openSaved(saved).ok).toBe(true);
    for (const patch of [
      { tag: { ...valid.tag, offset: [0, 1] } },
      { tag: { ...valid.tag, since: t + 1 } },
      { tag: { ...valid.tag, began: t - 3 } },
      { tag: { ...valid.tag, began: t + 1 } },
      { tag: { ...valid.tag, began: t - 0.5 } },
      { skid: { ...valid.skid, kind: "hop" } },
      { skid: { ...valid.skid, knees: t + 30 } },
      { pocket: { ...valid.pocket, grip: NaN } },
      { pocket: { ...valid.pocket, tagged: null } },
      { pocket: { ...valid.pocket, landing: t - 1 } },
    ]) {
      Object.assign(fielder, valid, patch);
      expect(openSaved(saved)).toEqual(damaged);
    }
  });
  it("rejects invalid slide vectors, phases, times and surface data", () => {
    const { saved, runner } = live();
    const initial = runner.slide!;
    const changes: Partial<NonNullable<RunnerNow["slide"]>>[] = [
      { bag: 7 as never },
      { way: 0 as never },
      { kind: "jump" as never },
      { phase: "stop" as never },
      { aim: NaN },
      { entry: 0 },
      { drag: -1 },
      { offset: Infinity },
      { lateral: 25 },
      { contact: -1 },
      { lost: 1 },
      { retouch: 1 },
    ];
    for (const patch of changes) {
      runner.slide = { ...initial, ...patch };
      expect(openSaved(saved)).toEqual(damaged);
    }
    runner.slide = initial;
    saved.setup.weather = { wind: [0, 0], celsius: 23, wetness: 0.8, park: { turf: "synthetic" } };
    expect(openSaved(saved).ok).toBe(true);
    saved.setup.weather.wetness = 1.1;
    expect(openSaved(saved)).toEqual(damaged);
  });
});
