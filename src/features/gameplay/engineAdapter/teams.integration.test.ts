import "fake-indexeddb/auto";

import { physiqueOf } from "@blipit/broadcast/timeline/physique";
import { castFor } from "@blipit/broadcast/timeline/stage";
import { advance, createGame, keepUp, openSaved, saveGame, startRunning } from "@blipit/engine";
import { REFERENCE_HEIGHT } from "@blipit/scene3d/motion/physique";
import { makeEngineGameStore } from "@feat/engineGames/storage/engineGameStore";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { describe, expect, it } from "vitest";

import { createTestDb } from "@test/helpers/db";
import { startEngineGame } from "@test/helpers/engine";

import { setupFrom } from "./teams";
import { restoreThrows, show } from "./view";

const state = startEngineGame().view();

describe("the teams in the engine, on the field and in a save", () => {
  it("uses the same throwing hand in the engine and on the field, independently of batting", () => {
    const game = structuredClone(state);
    const team = 1;
    const left = game.lineupOrder[team][1];
    const right = game.lineupOrder[team][4];
    game.lineupPositions[team][1] = "1B";
    game.lineupPositions[team][4] = "SS";
    game.playerOverrides[team][left] = {
      ...game.playerOverrides[team][left],
      throwingHand: "L",
    };
    game.playerOverrides[team][right] = {
      ...game.playerOverrides[team][right],
      throwingHand: "R",
    };
    game.handednessByTeam[team][left] = "R";
    game.handednessByTeam[team][right] = "L";
    const players = setupFrom(game, 1).teams[team].players;
    const cast = castFor(game);
    expect(players[left]).toMatchObject({ bats: "R", throws: "L" });
    expect(players[right]).toMatchObject({ bats: "L", throws: "R" });
    expect(cast.find((actor) => actor.role === "1B")).toMatchObject({
      playerId: left,
      side: "L",
      throws: "L",
    });
    expect(cast.find((actor) => actor.role === "SS")).toMatchObject({
      playerId: right,
      side: "R",
      throws: "R",
    });
  });

  it("defaults the fielding arm to the batting side, including old rosters", () => {
    const game = structuredClone(state);
    const ids = game.lineupOrder[1].slice(0, 3);
    game.handednessByTeam[1][ids[0]] = "L";
    game.handednessByTeam[1][ids[1]] = "R";
    game.handednessByTeam[1][ids[2]] = "S";
    for (const id of ids) delete game.playerOverrides[1][id].throwingHand;
    const players = setupFrom(game, 1).teams[1].players;
    expect(ids.map((id) => players[id].throws)).toEqual(["L", "R", "R"]);
    for (const actor of castFor(game)) {
      if (actor.team !== 1 || actor.role === "P" || !actor.playerId) continue;
      expect(players[actor.playerId].throws).toBe(actor.throws);
    }
  });

  it("uses the same automatic arm in the engine and broadcast", () => {
    const game = structuredClone(state);
    for (const player of Object.values(game.playerOverrides[1])) delete player.throwingHand;
    const players = setupFrom(game, 1).teams[1].players;
    for (const actor of castFor(game)) {
      if (actor.team !== 1 || actor.role === "P" || !actor.playerId) continue;
      expect(players[actor.playerId].throws).toBe(actor.throws);
    }
  });

  it("updates old saved fielders but keeps pitcher, switch-hitter, and recorded hands", () => {
    const game = structuredClone(state);
    const [left, switchHitter, recorded] = game.lineupOrder[1];
    const pitcher = game.rosterPitchers[1][game.activePitcherIdx[1]];
    const setup = setupFrom(game, 1);
    setup.teams[1].players[left].bats = "L";
    setup.teams[1].players[left].throws = "R";
    setup.teams[1].players[switchHitter].bats = "S";
    setup.teams[1].players[switchHitter].throws = "L";
    setup.teams[1].players[recorded].bats = "L";
    setup.teams[1].players[recorded].throws = "R";
    game.playerOverrides[1][recorded] = { ...game.playerOverrides[1][recorded], throwingHand: "R" };
    delete game.playerOverrides[1][left].throwingHand;
    delete game.playerOverrides[1][switchHitter].throwingHand;
    const before = startRunning(createGame(setup));
    const after = restoreThrows(game, before);
    expect(after.game.setup.teams[1].players[left].throws).toBe("L");
    expect(after.game.setup.teams[1].players[switchHitter].throws).toBe("L");
    expect(after.game.setup.teams[1].players[recorded].throws).toBe("R");
    expect(after.game.setup.teams[1].players[pitcher].throws).toBe(
      before.game.setup.teams[1].players[pitcher].throws,
    );
    expect(before.game.setup.teams[1].players[left].throws).toBe("R");
    expect(show(game, after).playerOverrides[1][left].throwingHand).toBe("L");
  });

  it("uses the saved engine's throwing arm even when a fielder changes positions", () => {
    const game = structuredClone(state);
    const team = 1;
    const id = game.lineupOrder[team][1];
    const setup = setupFrom(game, 1);
    setup.teams[team].players[id].throws = "L";
    game.playerOverrides[team][id] = { ...game.playerOverrides[team][id], throwingHand: "R" };
    const restored = show(game, startRunning(createGame(setup)));
    restored.lineupPositions[team][1] = "2B";
    expect(restored.playerOverrides[team][id].throwingHand).toBe("L");
    expect(castFor(restored).find((actor) => actor.playerId === id)).toMatchObject({
      role: "2B",
      throws: "L",
      side: "L",
    });
  });

  it("counts everybody as tall as he is drawn, so that his hand is where the ball leaves it", () => {
    const team = structuredClone(state);
    const [first, second, third] = team.lineupOrder[0];
    team.playerOverrides[0][first] = { physical: { heightCm: 168, bulk: 0.2, softness: 0.1 } };
    team.playerOverrides[0][second] = { physical: { heightCm: 194 } };
    team.playerOverrides[0][third] = {};
    const { players } = setupFrom(team, 1).teams[0];
    for (const [playerId, { heightCm }] of Object.entries(players)) {
      const drawn = physiqueOf(team, { team: 0, playerId, role: "batter" });
      expect(heightCm).toBeCloseTo(drawn.height * REFERENCE_HEIGHT, 6);
    }
    expect(new Set(Object.values(players).map((p) => p.heightCm)).size).toBeGreaterThan(10);
  });

  it("keeps the adjusted sheet across a save and deterministically plays on", () => {
    const team = structuredClone(state);
    for (const id of team.lineupOrder[0])
      team.playerOverrides[0][id] = {
        ...team.playerOverrides[0][id],
        physical: { heightCm: 200, weightKg: 115 },
      };
    const setup = setupFrom(team, 183);
    const first = startRunning(createGame(setup));
    const stepped = keepUp(first, advance(first.game, { until: "pitch" }));
    const saved = JSON.parse(JSON.stringify(saveGame(stepped)));
    const opened = openSaved(saved);
    expect(opened.ok).toBe(true);
    if (!opened.ok) throw new Error(opened.why);
    expect(opened.running.game.setup).toEqual(JSON.parse(JSON.stringify(setup)));
    const originalNext = advance(stepped.game, { until: "pitch" });
    expect(JSON.parse(JSON.stringify(advance(opened.running.game, { until: "pitch" })))).toEqual(
      JSON.parse(JSON.stringify(originalNext)),
    );
    expect(advance(createGame(setup), { until: "pitch" })).toEqual(
      advance(createGame(setup), { until: "pitch" }),
    );
  });

  it("continues an existing game that has no physical measurements", () => {
    const running = startRunning(createGame(setupFrom(state, 183)));
    const before = keepUp(running, advance(running.game, { until: "pitch" }));
    const opened = openSaved(JSON.parse(JSON.stringify(saveGame(before))));
    expect(opened.ok).toBe(true);
    if (!opened.ok) throw new Error(opened.why);
    const changed = structuredClone(state);
    const id = changed.lineupOrder[0][0];
    changed.playerOverrides[0][id].physical = { heightCm: 200, weightKg: 115 };
    expect(setupFrom(changed, 183).teams[0].players[id].ratings).not.toEqual(
      opened.running.game.setup.teams[0].players[id].ratings,
    );
    expect(JSON.stringify(advance(opened.running.game, { until: "pitch" }))).toBe(
      JSON.stringify(advance(before.game, { until: "pitch" })),
    );
  });

  it("uses the measurements in play, with a reproducible seed", () => {
    const makeSetup = (heightCm: number, weightKg: number) => {
      const team = structuredClone(state);
      for (const side of [0, 1] as const)
        for (const id of team.lineupOrder[side])
          team.playerOverrides[side][id] = {
            ...team.playerOverrides[side][id],
            physical: { heightCm, weightKg },
          };
      return { ...setupFrom(team, 183), tracks: false };
    };
    const light = makeSetup(170, 65);
    const heavy = makeSetup(200, 115);
    const play = (setup: typeof light) => advance(createGame(setup), { until: "half" }).events;
    expect(play(light)).not.toEqual(play(heavy));
    expect(play(light)).toEqual(play(light));
  });

  it("persists adjusted ratings in the engine game store", async () => {
    const team = structuredClone(state);
    const id = team.lineupOrder[0][0];
    team.playerOverrides[0][id] = { ...team.playerOverrides[0][id], physical: { heightCm: 200 } };
    const running = startRunning(createGame(setupFrom(team, 183)));
    const db = await createTestDb(getRxStorageMemory());
    try {
      const store = makeEngineGameStore(async () => db);
      expect(await store.create({ running })).toBe(true);
      const next = keepUp(running, advance(running.game, { until: "pitch" }));
      expect((await store.keep(next)).stored).toBe(true);
      const opened = await store.open(running.game.setup.gameId);
      expect(opened.ok).toBe(true);
      if (!opened.ok) throw new Error(opened.why);
      expect(opened.running.game.setup.teams[0].players[id].ratings).toEqual(
        running.game.setup.teams[0].players[id].ratings,
      );
      expect(JSON.stringify(advance(opened.running.game, { until: "pitch" }))).toBe(
        JSON.stringify(advance(next.game, { until: "pitch" })),
      );
    } finally {
      await db.close();
    }
  });
});
