import type { BallPath } from "@blipit/engine";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import type { SoundId } from "@blipit/scene3d/timeline/types";

import { soundOf } from "./hearStrikes";
import { TICKS } from "./recordedBall";
import type { ScriptDraft } from "./scriptDraft";

/** Seconds from the blow until he is up off his knees, as in the engine. */
const GETS_UP = 0.45;
/** Seconds that he takes to get down. */
const GOING_DOWN = 0.4;
/** Seconds after the pitch is at the plate in which one that touches nothing is by him. */
const GOES_BY = 0.08;

/** The mask and the mitt are his; the rest sounds as it does on anybody. */
const heardOn = (strike: { id: string; kind: string }): SoundId => {
  if (strike.id === "catcher:mask") return "mask";
  return strike.id === "catcher:mitt" ? "glove_catch" : (soundOf(strike) ?? "body");
};

/** The catcher goes down on his knees for a pitch in the dirt. Returns when he can go after the ball. */
export const goDown = (
  draft: ScriptDraft,
  { points, strikes = [] }: BallPath,
  { liveAt, aside = 0 }: { liveAt: number; aside?: number },
): number => {
  const catcher = draft.get("C");
  const first = strikes.find(({ id }) => id.startsWith("catcher:"));
  const struck = liveAt + (first ? first.tick / TICKS : GOES_BY);
  // He may have set up toward a corner. He faces the pitcher, so first base is to his right.
  const [stands] = catcher.where(struck - GOING_DOWN).at;
  catcher.sync({
    motion: "catcher_block",
    marker: "contact",
    at: struck,
    then: "catcher_crouch",
    target: [(stands - aside) / catcher.scale, 0, 0],
  });
  if (first?.id === "catcher:mitt") {
    const [, x, height, z] = points.find(([tick]) => tick >= first.tick)!;
    catcher.reach("glove", struck, [x, height + BALL_RADIUS, z], 0.2);
  }
  for (const strike of strikes.filter(({ id }) => id.startsWith("catcher:"))) {
    const [, x, height, z] = points.find((point) => point[0] >= strike.tick) ?? points[0];
    draft.sound(liveAt + strike.tick / TICKS, heardOn(strike), [x, height, z], 0.6);
  }
  return struck + GETS_UP;
};
