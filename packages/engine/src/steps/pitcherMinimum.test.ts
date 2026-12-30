import { describe, expect, it } from "vitest";

import type { Game, Order, Ruling } from "../contract";
import { awardFirst, onlyCount } from "../referee";
import { keepUp, openSaved, saveGame, startRunning } from "../save";
import { testSetup } from "../testing";
import { advance, createGame } from "./index";
import { pitcherMinimumRemaining } from "./orders";
import { batterId } from "./work";

const change = (game: Game, index = 0): Order => ({
  do: "changePitcher",
  side: 1,
  in: game.now.teams[1].bullpen[index]!,
});
const replace = (game: Game) => advance(game, { until: "now", orders: [change(game)] });
const refused = expect.objectContaining({ type: "refused", reason: "threeBatterMinimum" });

const finish = (game: Game, ruling: Ruling) =>
  advance({ ...game, phase: { at: "dead", ruling, play: null, pitch: null } }, { until: "phase" })
    .game;

/** The first real break, the home starter having pitched the top of the first. */
const firstBreak = () => advance(createGame(testSetup(2)), { until: "half" }).game;

describe("three-batter minimum", () => {
  it("protects both named starters, even the visitor while batting first", () => {
    const game = createGame(testSetup(2));
    const orders: Order[] = [
      change(game),
      { do: "changePitcher", side: 0, in: game.now.teams[0].bullpen[0]! },
    ];
    const result = advance(game, { until: "now", orders });
    expect(result.events).toEqual([refused, refused]);
    expect(result.game.now.teams).toEqual(game.now.teams);
  });

  it("rechecks each order and does not give the new pitcher the previous arm's exception", () => {
    const game = firstBreak();
    const result = advance(game, { until: "now", orders: [change(game), change(game, 1)] });
    expect(result.events.at(-1)).toEqual(refused);
    expect(result.game.now.teams[1].fielders.P).toBe(game.now.teams[1].bullpen[0]);
    const next = advance(result.game, { until: "half" }).game;
    expect(replace(next).events).toEqual([refused]);
    // No bench shortcut, even when there are no relievers left.
    const team = next.now.teams[1];
    team.bullpen = [];
    const sub: Order = { do: "substitute", side: 1, out: team.fielders.P, in: team.bench[0]! };
    expect(advance(next, { until: "now", orders: [sub] }).events).toEqual([refused]);
  });

  it.each([0, 1, 2, 3, 7])(
    "allows withdrawal after a third-out tag with %i completed batters, until the return",
    (faced) => {
      const game = advance(firstBreak(), { until: "half" }).game;
      const reliever = replace(game).game;
      const team = reliever.now.teams[1];
      team.battersFaced = faced;
      reliever.now.outs = 2;
      const tag = onlyCount(reliever.now, 1, 1);
      tag.outs.push({
        id: reliever.now.teams[0].batting[8]!,
        how: "tag",
        at: 2,
        credit: [team.fielders.SS],
        tick: 1,
      });
      const breakTime = finish(reliever, tag);
      expect(breakTime.now.teams[1].battersFaced).toBe(faced);
      expect(pitcherMinimumRemaining(breakTime, 1)).toBe(0);
      expect(replace(breakTime).events[0]?.type).toBe("changed");
      const beforeReturn = advance(breakTime, { until: "half" }).game;
      expect(replace(beforeReturn).events[0]?.type).toBe("changed");
      const back = advance(beforeReturn, { until: "phase" }).game;
      expect(pitcherMinimumRemaining(back, 1)).toBe(Math.max(1, 3 - faced));
      const inCount = finish(back, onlyCount(back.now, 1, 0));
      expect(replace(inCount).events).toEqual([refused]);
      let now = inCount;
      for (let i = faced; i < Math.max(3, faced + 1); i++) {
        now = finish(now, awardFirst(now.now, batterId(now), team.fielders.P, "intentionalWalk"));
        expect(pitcherMinimumRemaining(now, 1)).toBe(Math.max(0, 2 - i));
      }
      expect(replace(now).events[0]?.type).toBe("changed");
    },
  );

  it("keeps the pre-pitch window open through a manager prompt and idle steps", () => {
    const game = advance(firstBreak(), { until: "half" }).game;
    const asked = advance(game, {
      until: "pitch",
      orders: [
        { do: "takeSeat", seat: { role: "manager", side: 1 } },
        { do: "settings", side: 1, value: { shift: true } },
      ],
    }).game;
    expect(asked.open?.kind).toBe("shift");
    const paused = advance(asked, { until: "now" }).game;
    expect(pitcherMinimumRemaining(paused, 1)).toBe(0);
    expect(replace(paused).events[0]?.type).toBe("changed");
  });

  it("commits the returning arm on a pickoff before the first pitch of extras", () => {
    const setup = testSetup(43);
    setup.rules = { innings: 1, extraInningRunner: true, pickoffs: true };
    const top = advance(createGame(setup), { until: "half" }).game;
    const extras = advance(top, { until: "half" }).game;
    expect(extras.now.inning).toBe(2);
    expect(extras.now.teams[1].battersFaced).toBe(3);
    expect(pitcherMinimumRemaining(extras, 1)).toBe(0);
    const { game, events } = advance(extras, { until: "pitch" });
    expect(events.some((e) => e.type === "pickoff")).toBe(true);
    expect(game.now.pitchNo).toBe(extras.now.pitchNo);
    expect(pitcherMinimumRemaining(game, 1)).toBe(1);
    expect(replace(game).events).toEqual([refused]);
  });

  it("lets the computer hook a tired arm before the return or after the first batter", () => {
    const game = advance(firstBreak(), { until: "half" }).game;
    const hook = (at: Game) => {
      at.now.teams[1].pitches = 150;
      return advance(at, { until: "phase" }).events.some(
        (event) => event.type === "changed" && event.as === "pitch" && event.by === "computer",
      );
    };
    const back = advance(game, { until: "phase" }).game;
    expect(hook(game)).toBe(true);
    const count = finish(back, onlyCount(back.now, 1, 0));
    expect(hook(count)).toBe(false);
    const first = awardFirst(
      count.now,
      batterId(count),
      count.now.teams[1].fielders.P,
      "intentionalWalk",
    );
    expect(hook(finish(count, first))).toBe(true);
  });

  it("keeps the returning arm through a save and a pinch hitter, only for the fielding team", () => {
    const start = startRunning(createGame(testSetup(2)));
    const half = keepUp(start, advance(start.game, { until: "half" }));
    const fresh = keepUp(half, advance(half.game, { until: "half" }));
    const back = keepUp(fresh, advance(fresh.game, { until: "phase" }));
    const opened = openSaved(JSON.parse(JSON.stringify(saveGame(back))));
    if (!opened.ok) throw new Error(opened.why);
    const restored = opened.running.game;
    expect(restored.now.teams[1].battersFaced).toBeGreaterThanOrEqual(3);
    expect(pitcherMinimumRemaining(restored, 1)).toBe(1);
    expect(pitcherMinimumRemaining(restored, 0)).toBe(0);
    const counted = finish(restored, onlyCount(restored.now, 1, 0));
    const pinch = advance(counted, {
      until: "now",
      orders: [
        { do: "substitute", side: 0, out: batterId(counted), in: counted.now.teams[0].bench[0]! },
      ],
    }).game;
    expect(batterId(pinch)).not.toBe(batterId(counted));
    expect(replace(pinch).events).toEqual([refused]);
  });

  it("prevents an automatic quick hook after a leadoff double until the third batter", () => {
    const game = replace(advance(firstBreak(), { until: "half" }).game).game;
    const team = game.now.teams[1];
    team.pitches = 100;
    team.settings.quickHook = 1;
    game.now.asked = [];
    game.now.bases[1] = {
      id: game.now.teams[0].batting[8]!,
      earned: true,
      pitcher: team.fielders.P,
    };
    for (const faced of [1, 2, 3]) {
      team.battersFaced = faced;
      const { events } = advance(game, { until: "phase" });
      expect(
        events.some((e) => e.type === "changed" && e.as === "pitch" && e.by === "computer"),
      ).toBe(faced === 3);
    }
  });

  it("preserves both the break and a replacement's commitment across a save", () => {
    const start = startRunning(createGame(testSetup(2)));
    const half = keepUp(start, advance(start.game, { until: "half" }));
    const fresh = keepUp(half, replace(half.game));
    for (const running of [half, fresh]) {
      const saved = saveGame(running);
      const opened = openSaved(JSON.parse(JSON.stringify(saved)));
      if (!opened.ok) throw new Error(opened.why);
      expect(replace(opened.running.game)).toEqual(replace(running.game));
      expect(advance(opened.running.game, { until: "pitch" })).toEqual(
        advance(running.game, { until: "pitch" }),
      );
      // Old snapshots have no explicit break flag.
      const old = structuredClone(saved);
      delete old.snapshot!.now.teams[1].finishedHalf;
      const legacy = openSaved(old);
      if (!legacy.ok) throw new Error(legacy.why);
      expect(pitcherMinimumRemaining(legacy.running.game, 1)).toBe(running === half ? 0 : 3);
    }
  });
});
