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
import type { PlayScript } from "../timeline/playScript";
import type { MovementSource } from "../timeline/scriptDraft";
import type { Stage } from "../timeline/stage";
import { stageAfter } from "../timeline/stage";
import type { FromPlanner, PlannedPlay, PlanPlay, Prepare } from "./planner.messages";

const answer = (message: FromPlanner) => postMessage(message);
const loaded = loadGameRapier();
const builds = new WeakMap<object, PlannedPlay["builds"][number]>();

const movement: MovementSource = (build) => {
  const moves = currentMovement(build);
  if (moves) builds.set(moves, build ?? {});
  return moves;
};

/** The last script, which the next play mostly follows. */
let last: { id: number; script: PlayScript } | null = null;

const stageOf = (from: PlanPlay["from"]): Stage | null => {
  if ("stage" in from) return from.stage;
  if (last?.id !== from.planned) throw new Error("The script before it is gone");
  return stageAfter(last.script, from.at);
};

const plan = async ({ id, event, options, from, gearFalls }: PlanPlay) => {
  const rapier = await loaded;
  handInRapier(gearFalls ? rapier : null);
  const whole = buildPlayScript(event, { ...options, stage: stageOf(from), movement });
  last = { id, script: whole };
  const { event: _known, ...script } = whole;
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
