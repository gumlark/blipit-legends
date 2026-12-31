import { describe, expect, it } from "vitest";

import { keepUp, openSaved, saveGame, startRunning } from "../save";
import { testSetup } from "../testing";
import { advance, createGame, ENGINE_VERSION } from "./index";

const firstPitch = () => {
  const start = startRunning(createGame(testSetup(31)));
  return keepUp(start, advance(start.game, { until: "pitch" }));
};

describe("the pitches in one half", () => {
  it("counts deliveries once and starts the returning starter fresh for the half", () => {
    const first = firstPitch();
    const home = first.game.now.teams[1];
    expect(home.thisHalf).toBe(1);
    const bottom = advance(first.game, { until: "half" }).game;
    expect(bottom.now.teams[1].thisHalf).toBe(0);
    const top = advance(bottom, { until: "half" }).game;
    expect(top.now.teams[1].pitches).toBeGreaterThan(1);
    expect(top.now.teams[1].thisHalf).toBe(0);
    expect(advance(top, { until: "pitch" }).game.now.teams[1].thisHalf).toBe(1);
    expect(home.thisHalf).toBe(1);
  });

  it("charges a reliever only for their own deliveries", () => {
    const { game } = firstPitch();
    const team = game.now.teams[1];
    Object.assign(team, { battersFaced: 4, pitches: 23, thisHalf: 23 });
    const relief = team.bullpen[0]!;
    const next = advance(game, {
      until: "pitch",
      orders: [{ do: "changePitcher", side: 1, in: relief }],
    });
    expect(next.game.now.teams[1]).toMatchObject({
      fielders: { P: relief },
      pitches: 1,
      thisHalf: 1,
    });
  });

  it("keeps the workload on reload and starts counting on the next pitch of an old game", () => {
    const running = firstPitch();
    const saved = saveGame(running);
    const reopened = openSaved(JSON.parse(JSON.stringify(saved)));
    if (!reopened.ok) throw new Error(reopened.why);
    expect(reopened.running.game.now.teams[1].thisHalf).toBe(1);
    expect(advance(reopened.running.game, { until: "pitch" })).toEqual(
      advance(running.game, { until: "pitch" }),
    );
    const snapshot = saved.snapshot!;
    delete snapshot.now.teams[1].thisHalf;
    const old = openSaved({ ...saved, engine: "31", snapshot: { ...snapshot, engine: "31" } });
    if (!old.ok) throw new Error(old.why);
    expect(old.running.game.continuedBy).toEqual([ENGINE_VERSION]);
    expect(advance(old.running.game, { until: "pitch" }).game.now.teams[1]).toMatchObject({
      pitches: 2,
      thisHalf: 1,
    });
  });

  it.each([-1, 2, 1.2, Number.NaN, Number.MAX_SAFE_INTEGER + 1, "1", null])(
    "rejects an invalid count of %s",
    (thisHalf) => {
      const saved = saveGame(firstPitch());
      Object.assign(saved.snapshot!.now.teams[1], { thisHalf });
      expect(openSaved(saved)).toEqual({ ok: false, why: "damaged" });
    },
  );
});
