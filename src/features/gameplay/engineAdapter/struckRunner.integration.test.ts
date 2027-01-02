import {
  advance,
  ballAt,
  type BatPhysics,
  createGame,
  offRunner,
  type Ran,
  thrownPath,
} from "@blipit/engine";
import { hitBall, testSetup } from "@blipit/engine/testing";
import { beforeAll, describe, expect, it } from "vitest";

import { loadGamePhysics } from "./physics";

const FIRST = [19.4, -19.4] as const;
const SHORTSTOP = [-10, -34] as const;

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadGamePhysics();
});

describe("a throw and a runner in its way", () => {
  /** He runs from first toward second, `beside` metres out of the line of the throw. */
  const meet = (beside: number, by: BatPhysics | undefined = physics) => {
    const path = thrownPath(SHORTSTOP, FIRST, 36, 0, 0, { physics, targetHeight: 1.2 });
    const tick = 30;
    const at = ballAt(path, tick);
    const from = [at.x + 0.05 + beside, at.z + 0.05 - beside] as const;
    const runner: Ran = { id: "R", from, to: [from[0] - 0.1, from[1] - 0.1] };
    return { path, tick, off: offRunner(by, path, tick, runner) };
  };

  it("bounces off him, slower, from where it was", () => {
    const { path, tick, off } = meet(0);
    expect(off!.startTick).toBe(tick - 1);
    expect(off!.strikes![0]!.id).toBe("R");
    const [before, start] = [ballAt(path, tick - 1), ballAt(off!, tick - 1)];
    expect(Math.hypot(start.x - before.x, start.z - before.z)).toBeLessThan(0.02);
    expect(Math.abs(start.height - before.height)).toBeLessThan(0.02);
    const [a, b] = [ballAt(off!, tick + 5), ballAt(off!, tick + 6)];
    expect(Math.hypot(b.x - a.x, b.height - a.height, b.z - a.z) * 50).toBeLessThan(25);
  });

  it("goes on when it misses him, and without Rapier", () => {
    expect(meet(1.5).off).toBeNull();
    expect(meet(0, {} as BatPhysics).off).toBeNull();
  });
});

it("keeps a throw that hits a runner live until somebody fields it", () => {
  const setup = testSetup(1);
  const game = createGame(setup);
  const { play } = hitBall(setup, { speed: 35, angle: -4, spray: 9 }, { on: [true, false, false] });
  const [runner, batter] = play.runners;
  game.now.inning = 3;
  game.now.pitchNo = 1;
  const defense = game.now.teams[game.now.batting === 0 ? 1 : 0];
  game.now.bases[0] = { id: runner.id, pitcher: defense.fielders.P, earned: true };

  // The second baseman has just thrown down the baseline toward first.
  // The forced runner is halfway to second, running straight into the throw.
  const fielder = play.fielders.find((f) => f.spot === "2B")!;
  expect(fielder.id).toBe(defense.fielders["2B"]);
  Object.assign(fielder, { x: 5, z: -33.8 });
  Object.assign(runner, { along: 41, pace: 7 });
  Object.assign(batter, { along: 11, pace: 7 });
  play.tick = 110;
  play.firstUp = fielder.id;
  play.handled = [fielder.id];
  play.throws = 1;
  play.lastThrow = { by: fielder.id, tick: play.tick };
  const path = thrownPath([fielder.x, fielder.z], FIRST, 32, 0, play.tick, {
    physics,
    targetHeight: 0.9,
  });
  play.ball = { mode: "thrown", to: 1, path, wild: false };
  const middle = { x: 0, y: 0 };
  game.phase = {
    at: "live",
    play,
    count: null,
    decided: null,
    pitch: {
      flight: { kind: "fastball", arrives: 0.42, speed: 40, spot: middle, seen: middle },
      call: "inPlay",
      correct: true,
    },
  };

  let step = advance(game, { physics, until: "tick" });
  while (
    step.game.phase.at === "live" &&
    step.game.phase.play.ball.mode === "thrown" &&
    step.game.phase.play.tick < path.startTick + (path.arrives ?? path.lands)
  )
    step = advance(step.game, { physics, until: "tick" });
  expect(step.events.find((e) => e.type === "struck")).toMatchObject({
    runner: runner.id,
    by: fielder.id,
  });
  expect(step.game.phase).toMatchObject({
    at: "live",
    play: { ball: { mode: "loose" }, outs: [] },
  });
  const { events } = advance(step.game, { physics, until: "pitch" });
  const next = events.find((e) =>
    ["fielded", "out", "ballOver", "misplayed", "stopped", "playOver"].includes(e.type),
  );
  expect(next?.type).toBe("fielded");
});
