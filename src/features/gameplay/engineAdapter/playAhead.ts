/**
 * Works out the next pitch in a worker while the last one is still being watched. It plays along
 * with the page's game, so an action is all it needs to be told.
 *
 * Don't call this file `….worker`: those files are left out of the offline download.
 */
import type { FromAhead, GoOn, ToAhead } from "./ahead.messages";
import { loadGamePhysics } from "./physics";
import type { Session } from "./sessionType";
import { act } from "./simulation";
import { packStep } from "./stepPatch";

const answer = (message: FromAhead) => postMessage(message);
const loaded = loadGamePhysics();
const games = new Map<number, Session>();

const goOn = async ({ id, from, action, ahead }: GoOn) => {
  const physics = await loaded;
  const game = games.get(from);
  if (!game) throw new Error("The game before it is gone");
  // The page never goes back to one from before it, only back to it.
  for (const old of games.keys()) if (old < from) games.delete(old);
  const step = act(game, action, physics);
  games.set(id, step.game as Session);
  if (ahead) answer({ id, step: packStep(game, step) });
};

const takeUp = async ({ id, session }: Extract<ToAhead, { session: Session }>) => {
  // Everything in the order in which it came.
  await loaded;
  games.clear();
  games.set(id, session);
};

const failed = (error: unknown) => answer({ failed: String(error) });

addEventListener("message", ({ data }: MessageEvent<ToAhead>) => {
  ("session" in data ? takeUp(data) : goOn(data)).catch(failed);
});
loaded.then(() => answer({ ready: true }), failed);
