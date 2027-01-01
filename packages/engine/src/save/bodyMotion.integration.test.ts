import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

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

describe("mid-play saves with physical movement", () => {
  it("keeps the side of second chosen at release and allows older throws", () => {
    const { saved, play } = live();
    play.ball = {
      mode: "thrown",
      to: 2,
      wild: true,
      path: {
        startTick: play.tick - 1,
        points: [
          [0, 0, 1, -24],
          [4, 0, 1, -27],
        ],
        lands: 4,
        leaves: null,
      },
    };
    expect(openSaved(saved).ok).toBe(true);
    for (const behindSecond of [true, false]) {
      play.ball.behindSecond = behindSecond;
      const opened = openSaved(saved);
      expect(opened).toMatchObject({
        ok: true,
        running: { game: { phase: { play: { ball: { behindSecond } } } } },
      });
    }
    Object.assign(play.ball, { behindSecond: "no" });
    expect(openSaved(saved)).toEqual({ ok: false, why: "damaged" });
    Object.assign(play.ball, { behindSecond: true, to: 3 });
    expect(openSaved(saved)).toEqual({ ok: false, why: "damaged" });
  });
  it.each(["runner", "fielder"] as const)(
    "validates the %s's quickness and impact history",
    (role) => {
      const data = live();
      const player = data[role];
      delete player.quick;
      delete player.pushed;
      expect(openSaved(data.saved).ok).toBe(true);
      const pushed = { since: 1, tick: 2, change: 1.1, push: [0.8, -0.7] };
      const valid = { quick: 0.9, pushed };
      Object.assign(player, valid);
      expect(openSaved(data.saved).ok).toBe(true);
      const broken = [
        ...[null, 0, -1, Number.POSITIVE_INFINITY, NaN].map((quick) => ({ quick })),
        { pushed: null },
        { pushed: { ...pushed, since: NaN } },
        { pushed: { ...pushed, tick: null } },
        { pushed: { ...pushed, change: Infinity } },
        ...[null, {}, [1], [1, 2, 3], ["x", 1], [1, NaN]].map((push) => ({
          pushed: { ...pushed, push },
        })),
      ];
      for (const patch of broken) {
        Object.assign(player, valid, patch);
        expect(openSaved(data.saved), JSON.stringify(patch)).toEqual({ ok: false, why: "damaged" });
      }
    },
  );

  it("refuses a runner whose place beside his line is damaged", () => {
    const { saved, runner } = live();
    runner.aside = { x: 0.2, z: 0, vx: 0, vz: 0 };
    expect(openSaved(saved).ok).toBe(true);
    Object.assign(runner.aside, { x: null });
    expect(openSaved(saved)).toEqual({ ok: false, why: "damaged" });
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
});
