/** The page's side of the worker that plays skipped games. */
import { getDefaultDecisionValues } from "@feat/gameplay/context/managerDecisionValues";
import type { HeadlessGame, HeadlessGameOptions } from "@feat/gameplay/sim/headless";
import { appLog } from "@shared/utils/logger";

import type { PlayedGame, PlayGame } from "./skippedGames.messages";

/** A slow phone needs a few seconds for a game, and more for the first, which loads the physics. */
const SILENCE_MS = 60_000;
/** Memory goes back once a batch is over. */
const IDLE_MS = 10_000;

let worker: Worker | null = null;
/** Something went wrong with it, so this visit plays on the page, as before there was a worker. */
let gaveUp = false;
let idle: ReturnType<typeof setTimeout> | undefined;
/** Games are played one after the other, also when two callers ask at once. */
let last: Promise<unknown> = Promise.resolve();

const close = () => {
  clearTimeout(idle);
  worker?.terminate();
  worker = null;
};

const ask = (message: PlayGame): Promise<PlayedGame> =>
  new Promise((resolve, reject) => {
    clearTimeout(idle);
    worker ??= new Worker(new URL("./playSkippedGames.ts", import.meta.url), { type: "module" });
    const current = worker;
    const silence = setTimeout(() => stop(new Error("The worker didn't answer")), SILENCE_MS);
    const done = () => {
      clearTimeout(silence);
      current.onmessage = current.onerror = current.onmessageerror = null;
    };
    const stop = (error: Error) => {
      done();
      reject(error);
    };
    current.onmessage = ({ data }: MessageEvent<PlayedGame>) => {
      done();
      resolve(data);
    };
    // Also when its file can't be loaded, or is of another version and gone from the server.
    current.onerror = ({ message: reason }) => stop(new Error(reason || "The worker didn't start"));
    current.onmessageerror = () => stop(new Error("The worker's answer couldn't be read"));
    current.postMessage(message);
  });

const playInTurn = async (
  setup: HeadlessGameOptions["setup"],
): Promise<{ game: HeadlessGame | null } | null> => {
  if (gaveUp || typeof Worker === "undefined") return null;
  try {
    const answer = await ask({ setup, decisionValues: getDefaultDecisionValues() });
    if ("failed" in answer) throw new Error(answer.failed);
    idle = setTimeout(close, IDLE_MS);
    return answer;
  } catch (error) {
    // Its result would have been the same game, so playing it on the page changes nothing.
    appLog.warn("Skipped games are played on the page from now on:", error);
    gaveUp = true;
    close();
    return null;
  }
};

/**
 * Plays a game in the worker, from its seed.
 * @returns Null when that didn't work and the page has to play it. `game` is null when the teams
 *   can't play.
 */
export const playInWorker = (
  setup: HeadlessGameOptions["setup"],
): Promise<{ game: HeadlessGame | null } | null> => {
  const turn = last.then(() => playInTurn(setup));
  last = turn;
  return turn;
};
