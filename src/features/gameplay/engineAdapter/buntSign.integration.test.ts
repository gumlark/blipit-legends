import { advance, openSaved, saveGame } from "@blipit/engine";
import { applyChoices, showNewGame, throwPitch } from "@feat/gameplay/context/engine";
import { describe, expect, it } from "vitest";

import {
  type EngineGameFixture,
  gameBeforePickoffs,
  startEngineGame,
  WATCHING,
} from "@test/helpers/engine";

import { carryOver } from "./carryOver";
import { gameEngine } from "./session";
import type { Session } from "./sessionType";

const choices = {
  ...WATCHING,
  managerMode: true,
  decisionValues: { ...WATCHING.decisionValues, stealEnabled: false, buntEnabled: false },
};

const ready = () => {
  const game = startEngineGame(5);
  game.pitch();
  game.arrange((now) => {
    Object.assign(now, { inning: 1, batting: 0, outs: 0, balls: 0, strikes: 0, asked: ["met"] });
    now.teams[0].up = 4;
    now.bases = [{ id: "A3", pitcher: "H-arm1", earned: true }, null, null];
  });
  game.send(applyChoices(choices));
  return game;
};

const sign = (game: EngineGameFixture) => gameEngine.buntSign!(game.session(), game.view().atBat)!;
const restore = (session: Session) => {
  const opened = openSaved(JSON.parse(JSON.stringify(saveGame(session.running))));
  if (!opened.ok) throw new Error(opened.why);
  return { ...session, running: opened.running };
};

describe("between-pitch sacrifice sign", () => {
  it("calls off a private sign without changing the pitch or using up a future offer", () => {
    const game = ready();
    const baseline = game.session();
    const events = game.events();
    const log = [...game.log];
    const before = game.view();
    expect(sign(game).detail).toContain("A SS");
    game.send(sign(game).action!);
    expect(sign(game).active).toBe(true);
    expect(game.view()).toEqual(before);
    expect(game.log).toEqual(log);
    expect(game.events()).toEqual(events);
    game.send(sign(game).action!);
    expect(sign(game).active).toBe(false);
    expect(game.session().running.game.now).toEqual(baseline.running.game.now);
    const next = gameEngine.act(game.session(), throwPitch(choices));
    const expected = gameEngine.act(baseline, throwPitch(choices));
    expect(next.game.view).toEqual(expected.game.view);
    // Both accepted orders are numbered, even though neither is broadcast.
    expect(game.session().running.game.nextEvent).toBe(baseline.running.game.nextEvent + 2);
    for (const event of expected.events) {
      if (event.kind === "pitch" && event.recorded) {
        for (const step of event.recorded.steps) step.n += 2;
      }
    }
    expect(next.events).toEqual(expected.events);
    expect(next.lines).toEqual(expected.lines);
  });

  it("restores the private sign and shows the actual attempt without a second question", () => {
    const game = ready();
    game.send(sign(game).action!);
    const saved = restore(game.session());
    const resumed = startEngineGame();
    resumed.send(showNewGame(saved));
    expect(sign(resumed).active).toBe(true);
    const after = resumed.pitch(choices);
    expect(after).toEqual(game.pitch(choices));
    expect(after.pendingDecision).toBeNull();
    expect(resumed.session().notes.at(-1)?.swing).toEqual({ bunt: true });
    expect(resumed.log).toContain("Batter squares to bunt...");
  });

  it("keeps a converted pending prompt separate from an accepted sign", () => {
    const old = ready().view();
    const converted = carryOver({ ...old, pendingDecision: { kind: "bunt" } }, "bunt", 5)!;
    const opened = openSaved(converted.game);
    if (!opened.ok) throw new Error(opened.why);
    const session: Session = {
      running: opened.running,
      view: converted.view,
      closed: [],
      notes: [],
    };
    expect(session.running.game.setup.rules.pickoffs).toBeUndefined();
    expect(gameEngine.buntSign!(session, 0)).toEqual({ active: false, detail: expect.any(String) });
    const skipped = gameEngine.act(session, { type: "skip_decision" });
    expect(skipped.game.view.pitchKey).toBe(old.pitchKey);
    expect(skipped.game.view.pendingDecision).toBeNull();
    expect(skipped.lines).toEqual([]);
  });

  it("stays on across two throws but refuses an old cancellation at the same pitch count", () => {
    const game = gameBeforePickoffs(
      ([one, two], { running }) =>
        one.pickoff.attempt === 1 &&
        one.before.strikes < 2 &&
        one.before.outs < 2 &&
        // The computer has no tactic of its own on, and there is somebody to move over.
        !running.game.now.order &&
        !running.game.now.going &&
        running.game.now.bases.slice(0, 2).some(Boolean) &&
        [one, two].every(({ pickoff }) => pickoff.result === "return"),
      { throws: 2 },
    );
    const { pitchNo } = game.session().running.game.now;
    const manager = { ...choices, managedTeam: game.view().atBat };
    game.send(applyChoices(manager));
    game.send(sign(game).action!);
    const event = game.session().running.game.nextEvent;
    const team = game.session().running.game.now.teams[manager.managedTeam];
    const batter = team.batting[team.up]!;
    const length = game.log.length;
    for (const attempt of [1, 2]) {
      game.pitch(manager);
      expect(game.events().at(-1)).toMatchObject({
        kind: "pickoff",
        pickoff: { attempt, result: "return" },
      });
      expect(game.session().running.game.now.pitchNo).toBe(pitchNo);
      expect(sign(game).active).toBe(true);
    }
    expect(game.log.slice(length).join(" ")).not.toMatch(/bunt/i);
    const stale = advance(game.session().running.game, {
      until: "now",
      orders: [{ do: "buntSign", side: manager.managedTeam, batter, event, on: false }],
    });
    expect(stale.events).toMatchObject([{ type: "refused", reason: "notAnOption" }]);
    expect(stale.game.now.order).toBe("bunt");
    game.send(sign(game).action!);
    expect(sign(game).active).toBe(false);
  });

  it("enables the home manager only when batting and binds the sign to the home batter", () => {
    const game = ready();
    game.send(applyChoices({ ...choices, managedTeam: 1 }));
    expect(gameEngine.buntSign!(game.session(), 0)).toBeNull();
    const defense = gameEngine.buntSign!(game.session(), 1);
    expect(defense?.action).toBeUndefined();
    expect(defense?.detail).toContain("batting");
    game.arrange((now) => {
      now.batting = 1;
      now.teams[1].up = 1;
      now.bases = [null, { id: "H1", pitcher: "A-arm1", earned: true }, null];
    });
    expect(sign(game).action?.payload).toMatchObject({ side: 1, batter: "H2", on: true });
    const before = game.view();
    game.send(sign(game).action!);
    expect(game.view()).toEqual(before);
    expect(game.session().running.game.now.order).toBe("bunt");
    game.send(sign(game).action!);
    expect(game.session().running.game.now.order).toBeNull();
    expect(game.view()).toEqual(before);
  });

  it("refuses an order once delivery has started, even with a fresh event number", () => {
    const game = ready();
    const committed = advance(game.session().running.game, { until: "phase" }).game;
    expect(committed.phase.at).toBe("set");
    const result = advance(committed, {
      until: "now",
      orders: [{ do: "buntSign", side: 0, batter: "A5", event: committed.nextEvent, on: true }],
    });
    expect(result.events).toMatchObject([{ type: "refused", reason: "notAnOption" }]);
    expect(result.game.now.order).toBeNull();
  });

  it("clears on a new batter or returning control to the computer", () => {
    const game = ready();
    game.send(sign(game).action!);
    game.send({
      type: "make_substitution",
      payload: {
        teamIdx: 0,
        kind: "batter",
        lineupIdx: 4,
        benchPlayerId: "A-bench1",
        strategy: "balanced",
      },
    });
    expect(sign(game).active).toBe(false);
    expect(sign(game).detail).toContain("A Bench 1");
    game.send(sign(game).action!);
    game.send(applyChoices(WATCHING));
    expect(gameEngine.buntSign!(game.session(), 0)).toBeNull();
    expect(game.session().running.game.now.order).toBeNull();
  });

  it("explains conflicts, two strikes, two outs and empty bases", () => {
    const game = ready();
    game.arrange((now) => {
      now.going = "A3";
    });
    expect(sign(game)).toEqual({ active: false, detail: expect.stringMatching(/tactic/) });
    game.arrange((now) => {
      now.going = null;
      now.strikes = 2;
    });
    expect(sign(game).action).toBeUndefined();
    expect(sign(game).detail).toContain("strike three");
    game.arrange((now) => {
      now.strikes = 0;
      now.outs = 2;
    });
    expect(sign(game).action).toBeUndefined();
    expect(sign(game).detail).toContain("two outs");
    game.arrange((now) => {
      now.outs = 0;
      now.bases[0] = null;
    });
    expect(sign(game).action).toBeUndefined();
    expect(sign(game).detail).toContain("runner");
  });
});
