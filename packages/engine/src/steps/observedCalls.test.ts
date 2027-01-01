import { describe, expect, it } from "vitest";

import type { PitchFlight } from "../contract";
import { testSetup } from "../testing";
import { createGame } from "./advance";
import { tickLive } from "./pitch";
import { callInfieldFly, startPlay } from "./play";
import { dice, startWork } from "./work";

const pop = (spray = 0) => {
  const work = startWork(createGame(testSetup(703)));
  const { game } = work;
  const { batting, teams } = game.now;
  for (const bag of [0, 1] as const)
    game.now.bases[bag] = {
      id: teams[batting].batting[bag + 4]!,
      pitcher: teams[batting === 1 ? 0 : 1].fielders.P,
      earned: true,
    };
  const play = startPlay(
    game,
    dice(game),
    {
      start: "contact",
      launch: { speed: 19, angle: 66, spray },
      batterRuns: true,
      bunt: false,
      away: null,
      flight: 0.42,
      going: null,
      outs: [],
    },
    true,
  );
  if (play.ball.mode !== "batted") throw new Error("expected a fly");
  return { work, play, path: play.ball.path };
};

describe("the umpire's live view", () => {
  it("waits for a read and credits the same fielder whatever the unseen flight", () => {
    const a = pop(),
      b = pop();
    expect(a.play.outs).toHaveLength(0);
    expect(callInfieldFly(a.work.game, a.play)).toBeUndefined();
    a.play.tick = b.play.tick = 30;
    b.path.points = [...b.path.points.filter(([t]) => t <= 35), [130, 80, 0, -90]];
    b.path.lands = 130;
    b.play.landing = [80, -90];
    const call = callInfieldFly(a.work.game, a.play);
    expect(call).toMatchObject({ how: "infieldFly", tick: 30 });
    expect(callInfieldFly(b.work.game, b.play)).toEqual(call);
    expect(callInfieldFly(a.work.game, a.play)).toBeUndefined();
  });
  it.each([0, 75])("holds the fair/foul result until the play is known (spray %i)", (spray) => {
    const { work, play } = pop(spray);
    for (const f of play.fielders) f.busyUntil = 1000;
    const phase = {
      at: "live",
      play,
      decided: null,
      pitch: { flight: { arrives: 0.42 } as PitchFlight, call: "inPlay", correct: true },
      count: null,
    } as const;
    work.game.phase = phase;
    expect(play.foul).toBe(false);
    while (work.game.phase.at === "live" && play.tick < 1600) {
      expect(work.events.some((e) => e.type === "call")).toBe(false);
      tickLive(work, phase, true);
    }
    expect(work.events.filter((e) => e.type === "call")).toMatchObject([
      { call: spray ? "foul" : "inPlay" },
    ]);
    if (spray) expect(work.events.some((e) => e.type === "infieldFly")).toBe(false);
  });
});
