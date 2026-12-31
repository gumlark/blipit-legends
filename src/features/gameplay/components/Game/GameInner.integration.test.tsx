import * as React from "react";

import type { Strategy } from "@feat/gameplay/context/index";
import { useSeasonGameSync } from "@feat/leagues/hooks/useSeasonGameSync";
import { SaveStore } from "@feat/saves/storage/saveStore";
import * as analytics from "@shared/utils/analytics";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SaveRecord } from "@storage/types";
import { makeIdleEngine, makeIdleKeeper } from "@test/helpers/engine";
import { makeState } from "@test/testHelpers";

import Game from ".";

// jsdom doesn't implement showModal/close on <dialog>
HTMLDialogElement.prototype.showModal = vi.fn();
HTMLDialogElement.prototype.close = vi.fn();

// A started game is kept there until it is saved.
beforeEach(() => sessionStorage.clear());

// The app harness stubs only chimes. Exercise the full field with captions
// on a device without Web Audio instead of passing a partial mixer to it.
beforeEach(() => {
  vi.stubGlobal("AudioContext", undefined);
});
afterEach(() => vi.unstubAllGlobals());

vi.mock("@feat/leagues/hooks/useSeasonGameSync", () => ({ useSeasonGameSync: vi.fn() }));

vi.mock("@feat/gameplay/utils/announce", () => ({
  setChimeShare: vi.fn(),
  playDecisionChime: vi.fn(),
  setAnnouncementVolume: vi.fn(),
  setAlertVolume: vi.fn(),
  setMusicVolume: vi.fn(),
  getAnnouncementVolume: vi.fn().mockReturnValue(1),
  getAlertVolume: vi.fn().mockReturnValue(1),
  announce: vi.fn(),
  cancelAnnouncements: vi.fn(),
  isSpeechPending: vi.fn().mockReturnValue(false),
  setAnnouncementsSuppressed: vi.fn(),
  setBoothTalking: vi.fn(),
  isBoothTalking: vi.fn().mockReturnValue(false),
  canAnnounce: vi.fn().mockReturnValue(true),
  setSpeechRate: vi.fn(),
  playVictoryFanfare: vi.fn(),
  stopTune: vi.fn(),
  play7thInningStretch: vi.fn(),
}));

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

vi.mock("@shared/utils/saves", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shared/utils/saves")>();
  return {
    ...actual,
    currentSeedStr: vi.fn().mockReturnValue("9ix"),
  };
});

vi.mock("@shared/utils/rng", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shared/utils/rng")>();
  return {
    ...actual,
    getSeed: vi.fn().mockReturnValue(12345),
    restoreRng: vi.fn(),
    restoreSeed: vi.fn(),
    reinitSeed: vi.fn(),
  };
});

vi.mock("@feat/saves/storage/saveStore", () => ({
  SaveStore: {
    listSaves: vi.fn().mockResolvedValue([]),
    createSave: vi.fn().mockResolvedValue("save_1"),
    updateProgress: vi.fn().mockResolvedValue(undefined),
    deleteSave: vi.fn().mockResolvedValue(undefined),
    exportRxdbSave: vi.fn().mockResolvedValue("{}"),
    importRxdbSave: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@feat/saves/hooks/useSaveStore", () => ({
  useSaveStore: vi.fn(() => ({
    saves: [],
    createSave: vi.fn().mockResolvedValue("save_1"),
    appendEvents: vi.fn().mockResolvedValue(undefined),
    updateProgress: vi.fn().mockResolvedValue(undefined),
    deleteSave: vi.fn().mockResolvedValue(undefined),
    exportRxdbSave: vi.fn().mockResolvedValue("{}"),
    importRxdbSave: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock("rxdb/plugins/react", () => ({
  RxDatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@storage/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@storage/db")>();
  return { ...actual, getDb: vi.fn().mockResolvedValue({}) };
});

vi.mock("@shared/hooks/useCustomTeams", () => ({
  useCustomTeams: vi.fn(() => ({
    teams: [],
    loading: false,
    failed: false,
    createTeam: vi.fn(),
    updateTeam: vi.fn(),
    deleteTeam: vi.fn(),
    refresh: vi.fn(),
  })),
}));

vi.mock("@shared/hooks/useTeamWithRoster", () => ({
  useTeamWithRoster: vi.fn().mockReturnValue(null),
}));

const SEED_NUM = 12345;
const SEED_STR = SEED_NUM.toString(36); // matches what getSeed().toString(36) returns

const makeAutoSaveSlot = () => ({
  id: "autosave",
  name: "Auto-save — Mets vs Yankees · Inning 5",
  createdAt: 1000,
  updatedAt: 2000,
  seed: SEED_STR,
  homeTeamId: "Yankees",
  awayTeamId: "Mets",
  progressIdx: 25,
  setup: {
    strategy: "power" as Strategy,
    managedTeam: 1 as 0 | 1,
    managerMode: true,
    homeTeam: "Yankees",
    awayTeam: "Mets",
  },
  stateSnapshot: {
    state: makeState({ inning: 5, teams: ["Mets", "Yankees"] as [string, string] }),
    rngState: 42,
  },
  schemaVersion: 1,
});

describe("Game", () => {
  it("opens an engine save with one compact score and the full score below it", async () => {
    const adapter = await import("@feat/gameplay/engineAdapter");
    const slot = { ...makeAutoSaveSlot(), onEngine: true } as SaveRecord;
    const engine = makeIdleEngine({
      requiresPhysics: true,
      open: async ({ id }) => ({
        ok: true,
        game: { view: makeState({ gameInstanceId: id }), notes: [] },
        labels: { name: slot.name, seed: slot.seed, createdAt: 1, setup: slot.setup },
        keeper: makeIdleKeeper(id),
        settled: false,
      }),
    });
    const load = vi.spyOn(adapter, "loadGameEngine").mockResolvedValueOnce(engine);
    const { container } = render(<Game pendingLoadSave={slot} />);
    expect(
      await screen.findByTestId("broadcast-scorebug", {}, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("scoreboard")).toBeNull();
    const details = screen.getByTestId("game-details");
    expect(within(details).getByTestId("score-table")).toBeVisible();
    expect(within(details).getByTestId("batting-stats-table")).toBeVisible();
    expect(container.querySelector("[data-engine]")).toHaveAttribute("data-engine", "new");
    load.mockRestore();
  });
});
