import { answerFor, askForGame, type GiveAway } from "./gameTabs";

/**
 * Long enough for a game to be let go that was just left here, or for the tab that has it to
 * answer. After a reload the browser frees it only once the old page is gone, which can take a
 * slow phone more than a second.
 */
export const CLAIM_WAIT_MS = 5_000;
/** How long the other tab may take to store the game, once it has answered. */
export const GIVING_WAIT_MS = 20_000;

export interface GameClaim {
  /** Resolves once the game can be claimed again. */
  release: () => Promise<void>;
  /** The tab that had it didn't answer, and may wake up and write to the game. */
  isTaken: boolean;
  /** What to do when another tab wants the game. Until it is set, that tab waits. */
  onAsked: (giveAway: GiveAway) => void;
  /** Resolves when another tab has taken the game without an answer from here. */
  lost: Promise<void>;
}

/**
 * Why the game stays where it is: that tab didn't answer and runs a version that can't tell when
 * its game is taken, or it couldn't store the game.
 */
export type NotClaimed = "elsewhere" | "unsaved elsewhere";

const lockOf = (gameId: string) => `ballgame-engine-game:${gameId}`;
/** Held next to the game's own lock by versions that notice when their game is taken. */
const markOf = (gameId: string) => `${lockOf(gameId)}:can-be-taken`;

type Held = Pick<GameClaim, "release" | "lost">;

/** @returns Null when the lock isn't free and `ifAvailable` is set. */
const hold = (locks: LockManager, name: string, options: LockOptions): Promise<Held | null> =>
  new Promise((resolve, reject) => {
    let letGo = () => {};
    let isGranted = false;
    let lose = () => {};
    const lost = new Promise<void>((tell) => (lose = tell));
    const untilReleased = new Promise<void>((tell) => (letGo = tell));
    const request = locks
      .request(name, options, (lock) => {
        if (!lock) return resolve(null);
        isGranted = true;
        resolve({
          lost,
          release: async () => {
            letGo();
            await request;
          },
        });
        // The lock is held for as long as this promise is pending.
        return untilReleased;
      })
      .catch((err: unknown) => (isGranted ? lose() : reject(err)));
  });

const whenVisible = (): Promise<void> =>
  new Promise((resolve) => {
    if (document.visibilityState === "visible") return resolve();
    const check = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", check);
      resolve();
    };
    document.addEventListener("visibilitychange", check);
  });

/**
 * Keeps a game to this tab until `release` is called or the tab closes. Two tabs playing the same
 * game would write over each other, so the tab that has it is asked to store it and let go.
 *
 * @param insist Takes it also from a tab that doesn't answer and may be of an older version.
 * @returns Browsers without the Web Locks API can't tell, so there it always succeeds.
 */
export async function claimGame(gameId: string, insist = false): Promise<GameClaim | NotClaimed> {
  const locks = globalThis.navigator?.locks;
  if (!locks) {
    const lost = new Promise<void>(() => {});
    return { release: async () => {}, isTaken: false, onAsked: () => {}, lost };
  }

  const claimed = async (held: Held, isTaken: boolean): Promise<GameClaim> => {
    let onAsked: GameClaim["onAsked"] = () => {};
    const giveAway = new Promise<GiveAway>((resolve) => (onAsked = resolve));
    const stopAnswering = answerFor(gameId, () => giveAway);
    void held.lost.then(stopAnswering);
    const mark = await hold(locks, markOf(gameId), { steal: true }).catch(() => null);
    return {
      isTaken,
      onAsked,
      lost: held.lost,
      release: async () => {
        stopAnswering();
        await mark?.release();
        await held.release();
      },
    };
  };

  const free = await hold(locks, lockOf(gameId), { ifAvailable: true });
  if (free) return claimed(free, false);

  // A tab that was opened in the background takes nothing from the one that is being looked at.
  await whenVisible();
  const waiting = new AbortController();
  const giveUp = () => waiting.abort();
  let timer = setTimeout(giveUp, CLAIM_WAIT_MS);
  let isRefused = false;
  const stopListening = askForGame(gameId, (answer) => {
    clearTimeout(timer);
    if (answer === "wait") {
      timer = setTimeout(giveUp, GIVING_WAIT_MS);
      return;
    }
    isRefused = true;
    giveUp();
  });
  try {
    const given = await hold(locks, lockOf(gameId), { signal: waiting.signal });
    if (given) return await claimed(given, false);
  } catch (err) {
    if (!waiting.signal.aborted) throw err;
  } finally {
    clearTimeout(timer);
    stopListening();
  }
  if (isRefused) return "unsaved elsewhere";

  const { held = [] } = await locks.query();
  if (!insist && !held.some(({ name }) => name === markOf(gameId))) return "elsewhere";
  const taken = await hold(locks, lockOf(gameId), { steal: true });
  return taken ? claimed(taken, true) : "elsewhere";
}
