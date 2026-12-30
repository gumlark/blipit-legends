import type { BodyMeasurements } from "@blipit/engine";
import type { Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";

import type { BuildOptions } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";

/** What a script depends on. How bodies move is worked out on either side from the same numbers. */
export type PlanOptions = Omit<BuildOptions, "movement" | "pacing"> & {
  pacing: Exclude<Pacing, "instant">;
};

/** To the worker: who will play, so that their bodies are ready before the first play. */
export interface Prepare {
  bodies: BodyMeasurements[];
}
/** To the worker: a play to plan. */
export interface PlanPlay {
  id: number;
  event: PlayEvent;
  options: PlanOptions;
  /** Whether caps, helmets and masks can come off on the page by now. */
  gearFalls: boolean;
}

/** A script without what the page has already: the play itself and how its people's bodies move. */
export interface PlannedPlay {
  id: number;
  script: Omit<PlayScript, "event">;
  /** By actor: the build whose movement he has. Null for whoever has none. */
  builds: (Partial<BodyMeasurements> | null)[];
}
export type FromPlanner = { ready: true } | PlannedPlay | { id: number; failed: string };
