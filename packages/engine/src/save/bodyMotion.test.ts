import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { FielderNow, RunnerNow } from "../contract";
import type { BatPhysics } from "../physics";
import { advance, createGame, ENGINE_VERSION } from "../steps";
import { testSetup } from "../testing";
import { keepUp, openSaved, type Running, type SavedGame, saveGame, startRunning } from "./index";

let physics: BatPhysics;
let checkpoint: Running;
beforeAll(async () => {
  physics = await loadPhysics();
  // Find a real slide in the first game, then stop the engine before the runner touches the bag.
  let running = startRunning(createGame(testSetup(1, { tracks: true, spread: 20 })));
  for (let i = 0; i < 500 && running.game.phase.at !== "final"; i++) {
    const next = advance(running.game, { physics, until: "pitch" });
    if (next.events.some((e) => e.type === "playOver" && e.track?.slides?.length)) {
      for (let j = 0; j < 1600; j++) {
        running = keepUp(running, advance(running.game, { physics, until: "tick" }));
        const phase = running.game.phase;
        if (phase.at === "live" && phase.play.runners.some((r) => r.slide?.phase === "enter")) {
          checkpoint = running;
          return;
        }
      }
      break;
    }
    running = keepUp(running, next);
  }
  throw Error("Expected a live slide");
}, 20000);

const live = () => {
  const saved: SavedGame = JSON.parse(JSON.stringify(saveGame(checkpoint)));
  if (saved.snapshot?.phase.at !== "live") throw Error("Expected a live play");
  const play = saved.snapshot.phase.play;
  const runner = play.runners.find((r) => r.slide)!;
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

  it("keeps the committed line, call and result through JSON, with no old tracking rows", () => {
    const { saved } = live();
    const opened = openSaved(saved);
    if (!opened.ok) throw Error(opened.why);
    const resume = (running: Running) => {
      const next = advance(running.game, { physics, until: "pitch" });
      return {
        saved: saveGame(keepUp(running, next)),
        slides: next.events.flatMap((e) => (e.type === "playOver" ? (e.track?.slides ?? []) : [])),
      };
    };
    const result = resume(opened.running);
    expect(result.slides.length).toBeGreaterThan(0);
    expect(result).toEqual(resume(checkpoint));
  });
  it("continues a version 4 save without any new movement fields or a recording", () => {
    const { saved, play } = live();
    play.track = null;
    for (const f of play.fielders) {
      delete f.tag;
      delete f.skid;
      delete f.pocket;
    }
    for (const r of play.runners) delete r.slide;
    saved.engine = saved.snapshot!.engine = "4";
    const opened = openSaved(saved);
    if (!opened.ok) throw Error(opened.why);
    expect(opened.running.game.engine).toBe("4");
    expect(opened.running.game.continuedBy).toEqual([ENGINE_VERSION]);
    expect(advance(opened.running.game, { until: "pitch", physics }).game.phase.at).not.toBe(
      "live",
    );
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
