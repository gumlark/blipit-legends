import type { BallgameDb } from "@storage/db";
import { generateSaveId } from "@storage/generateId";
import type { GameEvent, GameSetup, ProgressSummary, SaveRecord } from "@storage/types";
import { OLD_GAMES } from "@test/oldEngine/games";

/** A game of the old engine that can still be played on. */
export const PLAYABLE_SNAPSHOT: NonNullable<SaveRecord["stateSnapshot"]> = {
  state: OLD_GAMES[2].states[0],
  rngState: 5,
};

/**
 * Writes saves the way the old engine left them on people's devices. The app only reads, converts,
 * exports and deletes those now.
 */
export const makeOldSaveWriter = (getDb: () => Promise<BallgameDb>) => ({
  createSave: async (
    { homeTeamId, awayTeamId, seed, setup }: GameSetup,
    { id = generateSaveId(), name }: { id?: string; name?: string } = {},
  ): Promise<string> => {
    const db = await getDb();
    const now = Date.now();
    await db.saves.insert({
      id,
      name: name ?? `${homeTeamId} vs ${awayTeamId}`,
      seed,
      homeTeamId,
      awayTeamId,
      createdAt: now,
      updatedAt: now,
      progressIdx: -1,
      setup,
      schemaVersion: 1,
    });
    return id;
  },

  appendEvents: async (saveId: string, events: GameEvent[]): Promise<void> => {
    const db = await getDb();
    const first = (await db.events.find({ selector: { saveId } }).exec()).length;
    await db.events.bulkInsert(
      events.map((event, i) => ({
        ...event,
        id: `${saveId}:${first + i}`,
        saveId,
        idx: first + i,
        ts: Date.now(),
        schemaVersion: 1,
      })),
    );
  },

  updateProgress: async (
    saveId: string,
    progressIdx: number,
    summary: ProgressSummary = {},
  ): Promise<void> => {
    const db = await getDb();
    await db.saves.findOne(saveId).patch({ ...summary, progressIdx, updatedAt: Date.now() });
  },
});
