import { describe, expect, it } from "vitest";

import {
  advance,
  applyManagerCall,
  createGame,
  type Game,
  keepUp,
  type ManagerCall,
  managerCalls,
  managerPitcherMinimum,
  openSaved,
  type Running,
  saveGame,
  type Side,
  startRunning,
} from "../index";
import { testSetup } from "../testing";
import { stealChance } from "./forecast";
import { FRESH_HALF } from "./seats";

const opening = (setup = testSetup(609)): Running => {
  const game = createGame(setup);
  return keepUp(
    startRunning(game),
    advance(game, {
      orders: [
        { do: "takeSeat", seat: { side: 0, role: "manager" } },
        { do: "takeSeat", seat: { side: 1, role: "manager" } },
      ],
      until: "phase",
    }),
  );
};

const pick = <K extends ManagerCall["kind"]>(game: Game, side: Side, kind: K, out?: string) => {
  const call = managerCalls(game, side).find(
    (item): item is Extract<ManagerCall, { kind: K }> =>
      item.kind === kind && (out === undefined || ("out" in item && item.out === out)),
  );
  if (!call) throw new Error("No " + kind + " available");
  return call;
};

const walk = (running: Running) =>
  keepUp(running, applyManagerCall(running.game, pick(running.game, 1, "intentionalWalk")));

const refused = (game: Game, call: ManagerCall) => {
  const result = applyManagerCall(game, call);
  expect(result.events).toMatchObject([{ type: "refused", order: null }]);
  expect(result.game).toEqual({ ...game, nextEvent: game.nextEvent + 1 });
};

describe("voluntary manager calls", () => {
  it("looks up choices without changing the next pitch, and refuses stale or foreign calls", () => {
    const { game } = opening();
    const before = advance(game, { until: "pitch" });
    const bunt = pick(game, 0, "bunt");
    expect(managerCalls(game, 0)).toEqual(managerCalls(game, 0));
    expect(advance(game, { until: "pitch" })).toEqual(before);
    expect(managerCalls(createGame(testSetup(609)), 0)).toEqual([]);
    for (const stale of [
      { ...bunt, gameId: "elsewhere" },
      { ...bunt, side: 1 as const },
      { ...bunt, nextEvent: bunt.nextEvent - 1 },
      { ...bunt, pitchNo: bunt.pitchNo + 1 },
      { ...bunt, batter: bunt.pitcher },
      { ...bunt, pitcher: bunt.batter },
      { ...bunt, question: "expired" },
    ])
      refused(game, stale);
    refused({ ...game, held: [] }, bunt);
    refused({ ...game, phase: { at: "final" } }, bunt);
    const delivery = advance(game, { until: "phase" }).game;
    expect(delivery.phase.at).toBe("delivery");
    refused(delivery, bunt);
    const signed = applyManagerCall(game, bunt);
    expect(signed.events).toMatchObject([{ type: "decided", by: "person", kind: "bunt" }]);
    expect(game.now.order).toBeNull();
    refused(signed.game, bunt);
  });

  it("preserves the exact open question and any committed pitch selection", () => {
    const { game } = opening();
    const bunt = pick(game, 0, "bunt");
    const asked = advance(game, {
      orders: [{ do: "takeSeat", seat: { role: "player", side: 1, id: bunt.pitcher } }],
      until: "phase",
    }).game;
    expect(asked.open?.kind).toBe("pitch");
    expect(managerCalls(asked, 1)).toEqual([]);
    refused(asked, bunt);
    const chosen = advance(asked, {
      answer: { by: "skip", question: asked.open!.id },
      until: "now",
    }).game;
    expect(chosen.chosen).toBeTruthy();
    expect(managerCalls(chosen, 0)).toEqual([]);
  });

  it("offers and cancels a steal below the prompt threshold without doubling up with a bunt", () => {
    const { game } = walk(opening());
    const team = game.now.teams[0];
    team.settings.stealAt = 1;
    const steal = pick(game, 0, "steal");
    const runner = game.now.bases[0]!.id;
    expect(steal).toMatchObject({ runner, to: 2, chance: stealChance(game, runner) });
    refused(game, { ...steal, runner: steal.batter });
    refused(game, { ...steal, to: 3 });
    const sent = applyManagerCall(game, steal).game;
    expect(sent.now.going).toBe(runner);
    expect(managerCalls(sent, 0).some((call) => call.kind === "bunt")).toBe(false);
    expect(advance(sent, { until: "pitch" }).events).toContainEqual(
      expect.objectContaining({ type: "going", runner, to: 2 }),
    );
    const held = applyManagerCall(sent, pick(sent, 0, "hold")).game;
    expect(held.now.going).toBeNull();
    const square = applyManagerCall(held, pick(held, 0, "bunt")).game;
    expect(square.now.order).toBe("bunt");
    expect(managerCalls(square, 0).some((call) => call.kind === "steal")).toBe(false);
    const away = applyManagerCall(square, pick(square, 0, "swingAway")).game;
    expect(away.now.order).toBeNull();
    away.now.strikes = 2;
    expect(managerCalls(away, 0).some((call) => call.kind === "bunt")).toBe(false);
    team.settings.steal = false;
    team.settings.bunt = false;
    team.settings.pinchHitter = false;
    game.now.teams[1].settings.intentionalWalk = false;
    expect(
      managerCalls(game, 0).every((item) => item.kind === "substitute" && item.out === runner),
    ).toBe(true);
    expect(managerCalls(game, 1).some((item) => item.kind === "intentionalWalk")).toBe(false);
    refused(game, steal);
  });

  it("offers only an open base, and restores a saved sign and its single decision", () => {
    const running = walk(walk(opening()));
    const steal = pick(running.game, 0, "steal");
    expect(steal).toMatchObject({ runner: running.game.now.bases[1]!.id, to: 3 });
    expect(managerCalls(running.game, 0).filter((call) => call.kind === "steal")).toHaveLength(1);
    expect(managerCalls(walk(running).game, 0).some((call) => call.kind === "steal")).toBe(false);
    for (const call of [steal, pick(running.game, 0, "bunt")]) {
      const result = applyManagerCall(running.game, call);
      const next = keepUp(running, result);
      const opened = openSaved(JSON.parse(JSON.stringify(saveGame(next))));
      if (!opened.ok) throw new Error(opened.why);
      expect(opened.running.game.now).toEqual(next.game.now);
      expect(keepUp(opened.running, result).book.decisions).toEqual(next.book.decisions);
      expect(advance(opened.running.game, { until: "pitch" })).toEqual(
        advance(next.game, { until: "pitch" }),
      );
    }
  });

  it("settles an intentional walk immediately, including forced runs and walk-offs", () => {
    const first = opening();
    const loaded = walk(walk(walk(first)));
    const { game } = loaded;
    expect(game.now.pitchNo).toBe(first.game.now.pitchNo);
    expect(game.now.score).toEqual([0, 0]);
    const call = pick(game, 1, "intentionalWalk");
    expect(call).toMatchObject({ scores: true, walkOff: false });
    const result = applyManagerCall(game, call);
    expect(result.events).toMatchObject([
      { type: "decided", by: "person", kind: "intentionalWalk", value: "walk" },
      {
        type: "playOver",
        ruling: { batter: "intentionalWalk", runs: [{ id: game.now.bases[2]!.id }] },
      },
    ]);
    expect(result.game.now.score).toEqual([1, 0]);
    expect(result.game.now.teams[1].pitches).toBe(0);
    expect(result.game.now.teams[1].battersFaced).toBe(4);
    expect(keepUp(loaded, result).book.plays).toHaveLength(4);
    game.now.inning = game.setup.rules.innings;
    game.now.batting = 1;
    game.now.bases = game.now.bases.map((runner, index) => ({
      ...runner!,
      id: game.now.teams[1].batting[index + 1]!,
      pitcher: game.now.teams[0].fielders.P,
    })) as typeof game.now.bases;
    const ending = pick(game, 0, "intentionalWalk");
    expect(ending).toMatchObject({ scores: true, walkOff: true });
    refused(game, { ...ending, walkOff: false });
    const final = applyManagerCall(game, ending);
    expect(final.game.phase.at).toBe("final");
    expect(final.events.at(-1)).toMatchObject({ type: "gameEnd", walkOff: true, score: [0, 1] });
    expect(managerCalls(final.game, 0)).toEqual([]);
  });
});

describe("manager lineup choices", () => {
  it("uses only the active hitter or named runners, preserves the count and retires their signs", () => {
    const { game } = walk(opening());
    game.now.strikes = 1;
    game.now.balls = 2;
    const signed = applyManagerCall(game, pick(game, 0, "bunt")).game;
    const hitter = pick(signed, 0, "substitute");
    expect(hitter.out).toBe(hitter.batter);
    refused(signed, { ...hitter, out: signed.now.teams[0].batting[4]! });
    refused(signed, { ...hitter, in: signed.now.teams[0].bullpen[0]! });
    const hit = applyManagerCall(signed, hitter);
    expect(hit.events).toMatchObject([{ type: "changed", as: "bat", by: "person" }]);
    expect(hit.game.now).toMatchObject({ balls: 2, strikes: 1, order: null });
    const team = hit.game.now.teams[0];
    expect(team.batting[team.up]).toBe(hitter.in);
    expect(team.used).toContain(hitter.out);
    expect(team.bench).not.toContain(hitter.in);
    const sent = applyManagerCall(hit.game, pick(hit.game, 0, "steal")).game;
    const runner = sent.now.bases[0]!;
    const legs = pick(sent, 0, "substitute", runner.id);
    refused(sent, { ...legs, in: hitter.out });
    const ran = applyManagerCall(sent, legs);
    expect(ran.events).toMatchObject([{ type: "changed", as: "run", by: "person" }]);
    expect(ran.game.now.going).toBeNull();
    expect(ran.game.now.bases[0]).toEqual({ ...runner, id: legs.in });
  });

  it("keeps bench players off the mound and relievers out of field replacements", () => {
    const { game } = opening();
    const team = game.now.teams[1];
    const catcher = pick(game, 1, "substitute", team.fielders.C);
    refused(game, { ...catcher, out: team.fielders.P });
    refused(game, { ...catcher, in: team.bullpen[0]! });
    const changed = applyManagerCall(game, catcher);
    expect(changed.events).toMatchObject([{ type: "changed", as: "field" }]);
    expect(changed.game.now.teams[1].fielders.C).toBe(catcher.in);
    expect(changed.game.now.teams[1].batting).toContain(catcher.in);
    refused(changed.game, catcher);
  });

  it("respects the minimum and the end of the half and rechecks the runner after relief", () => {
    const first = opening();
    const second = walk(first);
    const third = walk(second);
    const fourth = walk(third);
    expect(
      [first, second, third, fourth].map(({ game }) => managerPitcherMinimum(game, 1)),
    ).toEqual([3, 2, 1, 0]);
    expect(managerCalls(third.game, 1).some((item) => item.kind === "changePitcher")).toBe(false);
    const relief = pick(fourth.game, 1, "changePitcher");
    refused(fourth.game, { ...relief, out: fourth.game.now.teams[1].fielders.C });
    const next = applyManagerCall(fourth.game, relief);
    expect(next.events).toMatchObject([{ type: "changed", as: "pitch", stays: false }]);
    expect(next.game.now.teams[1].fielders.P).toBe(relief.in);
    expect(next.game.now.teams[1].used).toContain(relief.out);
    expect(managerPitcherMinimum(next.game, 1)).toBe(3);
    const fresh = second.game;
    fresh.now.inning++;
    fresh.now.bases = [null, null, null];
    fresh.now.asked = [FRESH_HALF];
    expect(managerPitcherMinimum(fresh, 1)).toBe(0);
    expect(managerPitcherMinimum(walk(second).game, 1)).toBe(1);
    third.game.now.teams[1].battersFaced = 3;
    const sent = applyManagerCall(third.game, pick(third.game, 0, "steal")).game;
    const changed = applyManagerCall(sent, pick(sent, 1, "changePitcher")).game;
    expect(changed.now.going).toBeNull();
    expect(pick(changed, 0, "steal").pitcher).toBe(changed.now.teams[1].fielders.P);
  });

  it("keeps the starter batting as DH after relief, without replacing both roles at once", () => {
    const setup = testSetup(611);
    const teams = setup.teams.map((team) => ({
      ...team,
      lineup: team.lineup.map((entry) =>
        entry.spot === "DH" ? { ...entry, id: team.startingPitcher } : entry,
      ),
    }));
    const { game } = opening({ ...setup, teams: [teams[0]!, teams[1]!] });
    game.now.teams[0].up = 2;
    expect(managerCalls(game, 0).some((call) => call.kind === "substitute")).toBe(false);
    game.now.teams[1].battersFaced = 3;
    const change = pick(game, 1, "changePitcher");
    const result = applyManagerCall(game, change);
    expect(result.events).toMatchObject([{ type: "changed", as: "pitch", stays: true }]);
    expect(result.game.now.teams[1].batting).toContain(change.out);
    expect(result.game.now.teams[1].used).not.toContain(change.out);
  });
});
