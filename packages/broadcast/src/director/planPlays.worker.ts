/**
 * Plans how plays look in a worker, so that the picture goes on moving meanwhile. The same play
 * and stage give the same script here and on the page.
 *
 * `….worker` keeps it out of the download that every visitor gets: 3D saves it with its own files.
 */
import { handInRapier } from "@blipit/scene3d/timeline/headgear";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { currentMovement, loadGameRapier } from "@feat/gameplay/engineAdapter/physics";

import { buildPlayScript } from "../timeline/buildScript";
import type { MovementSource } from "../timeline/scriptDraft";
import type { FromPlanner, PlannedPlay, PlanPlay, Prepare } from "./planner.messages";

const answer = (message: FromPlanner) => postMessage(message);
const loaded = loadGameRapier();
const builds = new WeakMap<object, PlannedPlay["builds"][number]>();

const movement: MovementSource = (build) => {
  const moves = currentMovement(build);
  if (moves) builds.set(moves, build ?? {});
  return moves;
};

const plan = async ({ id, event, options, gearFalls }: PlanPlay) => {
  const rapier = await loaded;
  handInRapier(gearFalls ? rapier : null);
  const { event: _known, ...script } = buildPlayScript(event, { ...options, movement });
  const actors = script.actors.map(({ movement: _moves, ...actor }): ActorTrack => actor);
  answer({
    id,
    script: { ...script, actors },
    builds: script.actors.map(({ movement: moves }) => (moves && builds.get(moves)) ?? null),
  });
};

addEventListener("message", ({ data }: MessageEvent<Prepare | PlanPlay>) => {
  if ("bodies" in data) {
    void loaded.then(
      () => {
        for (const build of data.bodies) currentMovement(build);
        answer({ ready: true });
      },
      () => undefined,
    );
  } else {
    plan(data).catch((error: unknown) => answer({ id: data.id, failed: String(error) }));
  }
});
