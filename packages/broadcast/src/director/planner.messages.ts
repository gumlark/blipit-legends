import type { BodyMeasurements } from "@blipit/engine";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";

import type { BuildOptions } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import type { Stage } from "../timeline/stage";

/** What a script depends on. How bodies move is worked out on either side from the same numbers. */
export type PlanOptions = Omit<BuildOptions, "movement" | "stage"> & {
  /** Where everybody is as the play begins: on this stage, or as they are `at` seconds into a script. */
  from: { stage: Stage | null } | { script: PlayScript; at: number };
};

/** To the worker: who will play, so that their bodies are ready before the first play. */
export interface Prepare {
  bodies: BodyMeasurements[];
}
/** To the worker: a play to plan. */
export interface PlanPlay {
  id: number;
  event: PlayEvent;
  options: Omit<BuildOptions, "movement" | "stage">;
  /** Seconds into a script that this worker planned, or the stage. */
  from: { stage: Stage | null } | { planned: number; at: number };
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
