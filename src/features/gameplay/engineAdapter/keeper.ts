import {
  advance,
  keepUp,
  openSaved,
  type Running,
  SAVE_FORMAT,
  type SavedGame,
  saveGame,
} from "@blipit/engine";
import { claimGame, type GameClaim } from "@feat/engineGames/storage/claimGame";
import { EngineGameStore } from "@feat/engineGames/storage/engineGameStore";
import {
  createGameSaver,
  type GameSaver,
  MAX_WAIT_FOR_PRESS_MS,
} from "@feat/engineGames/storage/gameSaver";
import { tellGameOpened } from "@feat/engineGames/storage/gameTabs";
import type { EngineGameApp } from "@feat/engineGames/storage/types";
import type {
  GameEngine,
  GameKeeper,
  GameLabels,
  KeepingOptions,
  NewGame,
  OpenedGame,
} from "@feat/gameplay/context/engine";
import { SaveStore } from "@feat/saves/storage/saveStore";
import { appLog } from "@shared/utils/logger";
import { withTimeOfDay } from "@shared/utils/timeOfDay";

import { decisionFor } from "./prompts";
import type { Session } from "./sessionType";
import { restoreThrowingSetup, restoreThrows, show, withThrowingHands } from "./view";

/** Settles once the games that this tab has left are stored and can be claimed again. */
let lettingGo: Promise<unknown> = Promise.resolve();

/** Games that were left and could not be stored yet. They are still tried for a while. */
const leftUnstored = new Map<string, GameSaver>();

/** Whoever opens such a game again gets its last position, and is the only one to store it. */
const finishLeft = async (id: string): Promise<void> => {
  const saver = leftUnstored.get(id);
  if (!saver) return;
  leftUnstored.delete(id);
  await saver.flush();
  await saver.drop();
};

/** Less than the other tab waits for an answer. */
const GIVE_WAIT_MS = MAX_WAIT_FOR_PRESS_MS / 2;

const exists = async (id: string): Promise<boolean> =>
  (await EngineGameStore.read(id)) !== undefined;

const appOf = ({ view }: NewGame, labels: GameLabels): EngineGameApp => ({ ...labels, view });

interface KeeperOptions {
  id: string;
  claim: Promise<GameClaim | null>;
  options: KeepingOptions;
  /** The record's own from when it was opened. */
  turn?: number;
  /** Set for a game that isn't in the database yet. */
  begin?: EngineGameApp;
}

const makeKeeper = ({
  id,
  claim,
  options: { onSaving, onTaken },
  turn,
  begin,
}: KeeperOptions): GameKeeper => {
  let isStored = begin === undefined;
  /** Deleted while it was played, or pushed out by a newer save. */
  let isGone = false;
  /** Another tab has it. */
  let isTaken = false;
  let isOver = false;
  /** Then its result counts, whoever has the game. */
  let isEndStored = false;
  let handedIn = 0;
  let ended: Promise<void> | null = null;
  const store: Parameters<typeof createGameSaver>[0]["store"] = {
    create: async (game) => {
      // A league game is no save, so it takes the place of none.
      const seasonGameId = begin?.setup.seasonGameId;
      isStored = seasonGameId
        ? await EngineGameStore.create({ ...game, seasonGameId })
        : await SaveStore.storeEngineGame(id, () => EngineGameStore.create(game));
      return isStored;
    },
    keep: async (running, app) => {
      const result = await EngineGameStore.keep(running, app, turn);
      if (!result.stored && result.why === "missing") isGone = true;
      if (!result.stored && result.why === "taken") lose();
      if (result.stored && app?.view?.gameOver) isEndStored = true;
      return result;
    },
  };
  const saver = createGameSaver({
    store,
    ...(begin && { begin: { app: begin } }),
    onProblem: () => {
      if (!isTaken) onSaving(false);
    },
    onRecovered: () => onSaving(true),
  });
  const letGo = (write: () => Promise<unknown>): Promise<void> => {
    ended ??= write()
      .then(() => claim)
      .then((claimed) => claimed?.release())
      .catch((err: unknown) => appLog.error(`Could not let go of game ${id}:`, err));
    lettingGo = Promise.all([lettingGo, ended]);
    return ended;
  };
  /** Nothing is stored any more: the other tab has the last position that was. */
  function lose() {
    if (isTaken || ended) return;
    isTaken = true;
    void letGo(saver.drop);
    if (!isEndStored) onTaken();
  }
  const isLost = () => isTaken && !isEndStored;
  void claim.then((claimed) => {
    void claimed?.lost.then(lose);
    claimed?.onAsked(async () => {
      const isStored = await saver.flush(GIVE_WAIT_MS);
      // It was lost before that, or the result is being counted. Both let go of it by themselves.
      if (isTaken || (isStored && isOver)) return true;
      if (!isStored) return false;
      isTaken = true;
      onTaken();
      // Half innings may be left that were refused before. They get one more try, and none later.
      await letGo(async () => {
        await saver.stop();
        void saver.drop();
      });
      return true;
    });
  });

  return {
    id,
    keep: (game, labels) => {
      isOver = game.view.gameOver;
      const { running, closed } = game as Session;
      saver.keep({ ...running, closed: closed.slice(handedIn) }, appOf(game, labels));
      handedIn = closed.length;
    },
    // Nothing is left to store of a game that was lost, which doesn't mean that it was stored.
    flush: async (maxWait) => (await saver.flush(maxWait)) && !isLost(),
    isGone: () => isGone,
    isTaken: isLost,
    exists: () => exists(id),
    position: (game, { name, createdAt, seed, setup }) => {
      const { view, running } = game as Session;
      if (isGone || isTaken || view.gameOver) return null;
      return {
        id,
        seed,
        progressIdx: view.pitchKey,
        setup,
        stateSnapshot: { state: view, rngState: null },
        engineGame: { game: saveGame(running), stored: isStored, name, createdAt, turn },
      };
    },
    stop: () =>
      letGo(async () => {
        if (!(await saver.stop())) leftUnstored.set(id, saver);
      }),
    drop: () => letGo(saver.drop),
    settle: async () => {
      await letGo(saver.stop);
      await EngineGameStore.settle(id);
    },
  };
};

/** For a game that was over when it was opened: there is nothing left to store. */
const finishedKeeper = (id: string, claim: GameClaim): GameKeeper => {
  const release = () => claim.release();
  // Its last picture can stay on screen here.
  claim.onAsked(() => release().then(() => true));
  return {
    id,
    keep: () => {},
    flush: async () => true,
    isGone: () => false,
    isTaken: () => false,
    exists: () => exists(id),
    position: () => null,
    stop: release,
    drop: release,
    settle: () => EngineGameStore.settle(id),
  };
};

export const beginKeeping: GameEngine["begin"] = (game, labels, options) => {
  const { running } = game as Partial<Session>;
  if (!running) return null;
  const id = running.game.setup.gameId;
  const claim = claimGame(id)
    .then((claimed) => (typeof claimed === "string" ? null : claimed))
    .catch(() => null);
  const keeper = makeKeeper({ id, claim, options, begin: appOf(game, labels) });
  tellGameOpened(id);
  keeper.keep(game, labels);
  void keeper.flush();
  return keeper;
};

type Stored = { game: SavedGame; app: Partial<EngineGameApp> };

type Playable = { running: Running | null; view: EngineGameApp["view"]; labels: GameLabels };

const read = ({ game, app }: Stored): Playable | "newer" | "damaged" => {
  const { view: stored, name = "", seed, createdAt = 0, setup } = app;
  if (game.format > SAVE_FORMAT) return "newer";
  if (!stored?.lineupOrder || !setup || seed === undefined) return "damaged";
  const labels = { name, seed, createdAt, setup };
  const view = withTimeOfDay(stored, labels);
  const opened = openSaved(game);
  if (opened.ok) {
    let running = restoreThrows(view, opened.running);
    const { open } = running.game;
    // Older saves can be waiting for a shift. Settle the question in the scorebook
    // before the first render, without throwing a pitch or undoing an existing shift.
    if (open?.kind === "shift") {
      const answer = { question: open.id, by: "skip" } as const;
      running = keepUp(running, advance(running.game, { answer, until: "now" }));
    }
    const shown = show(view, running);
    if (open?.kind === "shift" || shown.pendingDecision?.kind === "defensive_shift") {
      const current = running.game.open;
      shown.pendingDecision = current && decisionFor(shown, current);
    }
    return { running, view: shown, labels };
  }
  if (opened.why === "finished") {
    const savedSetup = restoreThrowingSetup(view, game.setup);
    return { running: null, view: withThrowingHands(view, savedSetup), labels };
  }
  return opened.why;
};

const open = async (
  save: Parameters<GameEngine["open"]>[0],
  claim: GameClaim,
  options: KeepingOptions,
): Promise<OpenedGame> => {
  const { id, engineGame: left, setup, stateSnapshot, seed } = save;
  const turnBefore = claim.isTaken ? await EngineGameStore.takeOver(id) : undefined;
  const record = await EngineGameStore.read(id);
  if (!record && (!left || left.stored)) return { ok: false, why: "missing" };

  const choices: Stored[] = record ? [{ game: record.body.game, app: record.body.app }] : [];
  // The page may have gone away before its last position could be written to the database. A tab
  // that lost the game can have noted a position too, which went another way.
  const isFurther =
    !record ||
    (record.status === "live" &&
      left &&
      (left.turn ?? 0) >= (turnBefore ?? record.body.turn ?? 0) &&
      left.game.book.next >= record.body.game.book.next);
  if (left && isFurther) {
    const { name, createdAt } = left;
    const app = { ...record?.body.app, name, createdAt, setup, seed, view: stateSnapshot?.state };
    choices.unshift({ game: left.game, app });
  }
  let found: ReturnType<typeof read> = "damaged";
  let isFromNote = false;
  for (const choice of choices) {
    found = read(choice);
    isFromNote = choice.game === left?.game;
    if (typeof found !== "string") break;
  }
  if (typeof found === "string") return { ok: false, why: found };

  const { running, view, labels } = found;
  if (!running) {
    const settled = record?.status === "settled";
    // The app may have closed before the events of a counted game were deleted.
    if (settled)
      EngineGameStore.settle(id).catch((err: unknown) => {
        appLog.warn(`Could not clean up after game ${id}:`, err);
      });
    return {
      ok: true,
      game: { view, notes: [] },
      labels,
      keeper: finishedKeeper(id, claim),
      settled,
    };
  }
  const game: Session = { running, view, closed: [], notes: [] };
  const begin = record ? undefined : appOf(game, labels);
  const keeper = makeKeeper({
    id,
    claim: Promise.resolve(claim),
    options,
    turn: record?.body.turn,
    begin,
  });
  // Until it shows, only this tab's note has it, and another tab may ask for the game before that.
  if (isFromNote) keeper.keep(game, labels);
  return { ok: true, game, labels, keeper, settled: true };
};

export const openStored: GameEngine["open"] = async (save, options) => {
  await lettingGo;
  await finishLeft(save.id);
  let claim: GameClaim | null = null;
  try {
    // That one can't be opened here, so it isn't taken from the tab that can.
    const record = await EngineGameStore.read(save.id);
    if (record && record.format > SAVE_FORMAT) return { ok: false, why: "newer" };
    const claimed = await claimGame(save.id, options);
    if (typeof claimed === "string") return { ok: false, why: claimed };
    claim = claimed;
    const opened = await open(save, claim, options);
    if (!opened.ok) await claim.release();
    else tellGameOpened(save.id);
    return opened;
  } catch (err) {
    appLog.error(`Could not open game ${save.id}:`, err);
    await claim?.release();
    return { ok: false, why: "damaged" };
  }
};
