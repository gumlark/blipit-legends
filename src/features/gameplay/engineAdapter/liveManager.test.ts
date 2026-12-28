import { applyChoices, giveSign, goOn } from "@feat/gameplay/context/engine";
import { describe, expect, it } from "vitest";

import { startEngineGame, WATCHING } from "@test/helpers/engine";

import { gameEngine } from "./session";

function playing(side: 0 | 1) {
  const game = startEngineGame(5);
  game.pitch();
  game.arrange((now) =>
    Object.assign(now, {
      inning: 2,
      batting: 0,
      strikes: 0,
      outs: 0,
      balls: 1,
      asked: ["met"],
      bases: [null, null, null],
    }),
  );
  game.send(applyChoices({ ...WATCHING, managerMode: true, managedTeam: side }));
  return game;
}

describe("between pitches", () => {
  it("accepts a sign once, never throws on save, and keeps a stale cancel out of another session", () => {
    const game = playing(0);
    const source = game.session();
    const before = source.view.pitchKey;
    const bunt = gameEngine.availableCalls!(source, 0).calls.find((c) => c.kind === "bunt")!;
    expect(bunt).toBeDefined();
    const sign = giveSign(source, bunt);
    expect(gameEngine.act(source, sign).game.answered).toBe("wait");
    game.send(sign);
    expect(game.session().running.game.now.order).toBe("bunt");
    const first = game.session();
    expect(first.answered).toBeUndefined();
    game.send(sign);
    expect(game.session()).toBe(first);
    game.send(goOn());
    expect(game.view().pitchKey).toBe(before);
    expect(game.session().acceptedCall).toBe(bunt);
    const cancel = gameEngine.availableCalls!(game.session(), 0).calls.find(
      (c) => c.kind === "swingAway",
    )!;
    game.send(giveSign(game.session(), cancel));
    expect(game.session().running.game.now.order).toBeNull();
    const next = playing(0);
    const fresh = next.session();
    next.send(sign);
    expect(next.session()).toBe(fresh);
  });
  it("records a no-pitch walk once and only offers it to the manager in the field", () => {
    const game = playing(1);
    const source = game.session();
    expect(gameEngine.availableCalls!(source, 0).calls).toEqual([]);
    const walk = gameEngine.availableCalls!(source, 1).calls.find(
      (c) => c.kind === "intentionalWalk",
    )!;
    expect(walk).toBeDefined();
    const sign = giveSign(source, walk);
    game.send(sign);
    game.send(sign);
    expect(game.view().baseRunnerIds[0]).toBe(walk.batter);
    expect(game.view().decisionLog.filter((s) => s.endsWith(":ibb"))).toHaveLength(1);
    expect(game.session().running.game.now.pitchNo).toBe(source.running.game.now.pitchNo);
    expect(game.log.join(" ")).toMatch(/intentional/i);
  });
});
