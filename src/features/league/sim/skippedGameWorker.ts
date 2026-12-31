/** The page's side of the workers that play skipped games. */
import { isTouch } from "@blipit/broadcast/isTouch";
import { getDefaultDecisionValues } from "@feat/gameplay/context/managerDecisionValues";
import type { HeadlessGame, HeadlessGameOptions } from "@feat/gameplay/sim/headless";
import { appLog } from "@shared/utils/logger";

import type { PlayedGame, PlayGame } from "./skippedGames.messages";

/** A slow phone needs a few seconds for a game, and more for the first, which loads the physics. */
const SILENCE_MS = 60_000;
/** Memory goes back once a batch is over. */
const IDLE_MS = 10_000;

/**
 * How many games to play side by side here; a day has four in a small league, eight in the biggest.
 * Each worker has its own engine and physics, about 100 MB. A device that says it is small plays
 * one after the other. Every other phone or tablet plays four: Safari and Firefox don't tell the
 * memory, and what they don't tell must not make a phone slower than the next one. A computer goes
 * by its memory and cores, and eight are for a big one.
 */
export const gamesSideBySide = (): number => {
  if (gaveUp || typeof Worker === "undefined") return 1;
  const { hardwareConcurrency: cores = 1, deviceMemory: gigabytes } = navigator as Navigator & {
    deviceMemory?: number;
  };
  if (cores < 4 || (gigabytes !== undefined && gigabytes < 4)) return 1;
  if (isTouch()) return 4;
  const hasRoom = gigabytes === undefined ? cores >= 8 : gigabytes >= 8;
  if (!hasRoom) return 2;
  return cores >= 12 ? 8 : 4;
};

/** Every worker plays one game at a time. The second one starts only when two games are asked for. */
const free: Worker[] = [];
let playing = 0;
const waiting: (() => void)[] = [];
/** Something went wrong with one, so this visit plays on the page, as before there were workers. */
let gaveUp = false;
let idle: ReturnType<typeof setTimeout> | undefined;

const closeFree = () => {
  clearTimeout(idle);
  for (const worker of free.splice(0)) worker.terminate();
};

const ask = (worker: Worker, message: PlayGame): Promise<PlayedGame> =>
  new Promise((resolve, reject) => {
    const silence = setTimeout(() => stop(new Error("The worker didn't answer")), SILENCE_MS);
    const done = () => {
      clearTimeout(silence);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
    };
    const stop = (error: Error) => {
      done();
      reject(error);
    };
    worker.onmessage = ({ data }: MessageEvent<PlayedGame>) => {
      done();
      resolve(data);
    };
    // Also when its file can't be loaded, or is of another version and gone from the server.
    worker.onerror = ({ message: reason }) => stop(new Error(reason || "The worker didn't start"));
    worker.onmessageerror = () => stop(new Error("The worker's answer couldn't be read"));
    worker.postMessage(message);
  });

/**
 * Plays a game in a worker, from its seed. Its result doesn't depend on what else is played.
 * @returns Null when that didn't work and the page has to play it. `game` is null when the teams
 *   can't play.
 */
export const playInWorker = async (
  setup: HeadlessGameOptions["setup"],
): Promise<{ game: HeadlessGame | null } | null> => {
  // Whoever is done hands its place over, so `playing` stays as it is.
  if (playing >= gamesSideBySide()) await new Promise<void>((resolve) => waiting.push(resolve));
  else playing++;
  clearTimeout(idle);
  let worker: Worker | undefined;
  try {
    if (gaveUp || typeof Worker === "undefined") return null;
    worker =
      free.pop() ??
      new Worker(new URL("./playSkippedGames.ts", import.meta.url), { type: "module" });
    const answer = await ask(worker, { setup, decisionValues: getDefaultDecisionValues() });
    if ("failed" in answer) throw new Error(answer.failed);
    free.push(worker);
    return answer;
  } catch (error) {
    // Its result would have been the same game, so playing it on the page changes nothing.
    appLog.warn("Skipped games are played on the page from now on:", error);
    gaveUp = true;
    worker?.terminate();
    return null;
  } finally {
    const next = waiting.shift();
    if (next) next();
    else playing--;
    if (gaveUp) closeFree();
    else if (playing === 0) idle = setTimeout(closeFree, IDLE_MS);
  }
};
