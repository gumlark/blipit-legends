import "fake-indexeddb/auto";

import type { GameClaim } from "@feat/engineGames/storage/claimGame";
import { EngineGameStore } from "@feat/engineGames/storage/engineGameStore";
import type { GiveAway } from "@feat/engineGames/storage/gameTabs";
import type { GameLabels } from "@feat/gameplay/context/engine";
import { gameEngine } from "@feat/gameplay/engineAdapter";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import { createTestDb } from "@test/helpers/db";
import { startEngineGame } from "@test/helpers/engine";

const tabs = vi.hoisted(() => ({
  db: null as unknown,
  ask: null as GiveAway | null,
  release: vi.fn(async () => {}),
}));
vi.mock("@storage/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@storage/db")>()),
  getDb: async () => tabs.db,
}));
vi.mock("@feat/engineGames/storage/claimGame", () => ({
  claimGame: async (): Promise<GameClaim> => ({
    isTaken: false,
    release: tabs.release,
    lost: new Promise(() => {}),
    onAsked: (giveAway) => (tabs.ask = giveAway),
  }),
}));

const ID = "game_1";
const labels: GameLabels = {
  name: "",
  seed: "a1",
  createdAt: 5,
  setup: {
    strategy: "balanced",
    managedTeam: null,
    managerMode: false,
    awayTeam: "away",
    homeTeam: "home",
  },
};

let db: BallgameDb;
beforeEach(async () => {
  db = await createTestDb(getRxStorageMemory());
  tabs.db = db;
  tabs.release.mockClear();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.close();
});

const pitchStored = async () => (await EngineGameStore.read(ID))?.body.app.view?.pitchKey;
const begin = async () => {
  const game = startEngineGame(1, { gameInstanceId: ID });
  const onTaken = vi.fn();
  const keeper = gameEngine.begin(game.session(), labels, { onSaving: () => {}, onTaken })!;
  await keeper.flush();
  const play = (pitches: number) => {
    for (let i = 0; i < pitches; i++) game.pitch();
    keeper.keep(game.session(), labels);
  };
  return { game, keeper, onTaken, play };
};

describe("a tab that is asked for its game", () => {
  it("stores the last pitch before it lets go, and nothing after that", async () => {
    const { game, keeper, onTaken, play } = await begin();
    play(5);
    const { pitchKey } = game.view();
    expect(await pitchStored()).toBeLessThan(pitchKey);
    let atRelease: number | undefined;
    tabs.release.mockImplementationOnce(async () => {
      atRelease = await pitchStored();
    });
    expect(await tabs.ask!()).toBe(true);
    expect(atRelease).toBe(pitchKey);
    expect(onTaken).toHaveBeenCalledOnce();

    play(5);
    expect(await keeper.flush()).toBe(false);
    expect(keeper.position(game.session(), labels)).toBeNull();
    expect(await pitchStored()).toBe(pitchKey);
  });

  it("keeps the game when it can't store it", async () => {
    const { keeper, onTaken, play } = await begin();
    const write = vi
      .spyOn(db.engineGames.storageInstance, "bulkWrite")
      .mockRejectedValue(new Error("disk full"));
    play(5);
    expect(await tabs.ask!()).toBe(false);
    expect(tabs.release).not.toHaveBeenCalled();
    expect(onTaken).not.toHaveBeenCalled();
    write.mockRestore();
    expect(await keeper.flush()).toBe(true);
    await keeper.stop();
  });

  it("stores a position that only its own note had, before the game shows", async () => {
    const { game, keeper } = await begin();
    for (let i = 0; i < 5; i++) game.pitch();
    const left = keeper.position(game.session(), labels)!;
    await keeper.stop();
    expect(await pitchStored()).toBeLessThan(left.progressIdx);
    const opened = await gameEngine.open(left, { onSaving: () => {}, onTaken: () => {} });
    expect(opened.ok).toBe(true);
    expect(await tabs.ask!()).toBe(true);
    expect(await pitchStored()).toBe(left.progressIdx);
  });
});
