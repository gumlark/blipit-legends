import "fake-indexeddb/auto";

import { saveGame } from "@blipit/engine";
import { type GameLabels, type NewGame, throwPitch } from "@feat/gameplay/context/engine";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { expect, it, vi } from "vitest";

import { createTestDb } from "@test/helpers/db";
import { startEngineGame, WATCHING } from "@test/helpers/engine";

import { gameEngine } from ".";
import type { Session } from "./sessionType";

const disk = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@storage/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@storage/db")>()),
  getDb: async () => disk.db,
}));

const saveLabels: GameLabels = {
  name: "Seventh-inning stretch",
  seed: "1",
  createdAt: 10,
  setup: {
    strategy: "balanced",
    managedTeam: 0,
    managerMode: false,
    awayTeam: "away",
    homeTeam: "home",
  },
};

const pitch = (game: NewGame) => gameEngine.act(game, throwPitch(WATCHING));

const expectSamePosition = (actual: NewGame, expected: NewGame) => {
  const { inning, atBat, outs, balls, strikes, pitchKey, atBatPitches, pitcherPitchCount } =
    expected.view;
  expect(actual.view).toMatchObject({
    inning,
    atBat,
    outs,
    balls,
    strikes,
    pitchKey,
    atBatPitches,
    pitcherPitchCount,
  });
  const saved = (game: NewGame) => JSON.parse(JSON.stringify(saveGame((game as Session).running)));
  expect(saved(actual)).toEqual(saved(expected));
};

/** The bottom of the seventh in the first of these games that opens it with a called strike. */
const atTheStretch = () => {
  for (let seed = 1; seed <= 30; seed++) {
    // Play through the actual third out so the previous half’s last pitch is still on the chart.
    const fixture = startEngineGame(seed);
    for (let i = 0; i < 300; i++) {
      const { inning, atBat } = fixture.view();
      if (inning === 7 && atBat === 1) break;
      fixture.pitch();
    }
    const stretch = fixture.session();
    if (stretch.view.inning !== 7 || stretch.view.atBat !== 1) continue;
    const first = pitch(stretch);
    if (first.game.view.atBatPitches?.at(-1)?.outcome === "called_strike")
      return { stretch, first, labels: { ...saveLabels, seed: String(seed) } };
  }
  throw Error("No bottom of the seventh opened with a called strike");
};

it("resumes the bottom of the seventh before or just after the unseen first pitch", async () => {
  const { stretch, first, labels } = atTheStretch();
  expect(stretch.view).toMatchObject({ inning: 7, atBat: 1, outs: 0, balls: 0, strikes: 0 });
  expect(first.game.view).toMatchObject({
    pitchKey: stretch.view.pitchKey + 1,
    balls: 0,
    strikes: 1,
  });

  const db = await createTestDb(getRxStorageMemory());
  disk.db = db;
  try {
    const keeper = gameEngine.begin(stretch, labels, { onSaving: () => {}, onTaken: () => {} })!;
    await keeper.stop();
    const before = await gameEngine.open(
      { id: keeper.id },
      { onSaving: () => {}, onTaken: () => {} },
    );
    if (!before.ok) throw Error(before.why);
    const delivered = pitch(before.game).game;
    const left = before.keeper.position(delivered, before.labels);
    await before.keeper.stop();
    expectSamePosition(before.game, stretch);
    expectSamePosition(delivered, first.game);

    // The page exits with a newer position than the last database write.
    expect(left?.progressIdx).toBe(first.game.view.pitchKey);
    const after = await gameEngine.open(JSON.parse(JSON.stringify(left)), {
      onSaving: () => {},
      onTaken: () => {},
    });
    if (!after.ok) throw Error(after.why);
    await after.keeper.stop();
    let resumed = after.game;
    let uninterrupted = first.game;
    expectSamePosition(resumed, uninterrupted);
    for (let i = 0; i < 4; i++) {
      const actual = pitch(resumed);
      const expected = pitch(uninterrupted);
      expect(actual.lines).toEqual(expected.lines);
      expect(actual.events.map((event) => event.kind)).toEqual(
        expected.events.map((event) => event.kind),
      );
      resumed = actual.game;
      uninterrupted = expected.game;
      expectSamePosition(resumed, uninterrupted);
    }
  } finally {
    await db.close();
  }
});
