/** The page's side of the worker that plans how plays look. */
import type { BodyMeasurements } from "@blipit/engine";
import { canFall } from "@blipit/scene3d/timeline/headgear";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { appLog } from "@shared/utils/logger";

import type { PlayScript } from "../timeline/playScript";
import type { FromPlanner, PlannedPlay, PlanOptions, PlanPlay, Prepare } from "./planner.messages";

export interface PlayPlanner {
  /**
   * The script of this play, a moment later; null when it could not be planned. Returns null at
   * once while it isn't ready, or has given up: then whoever asks plans the play.
   */
  plan(event: PlayEvent, options: PlanOptions): Promise<PlayScript | null> | null;
}

/** A worker has a physics of its own, about 100 MB. The smallest devices plan on the page. */
const hasRoom = (): boolean => {
  const { hardwareConcurrency: cores = 1, deviceMemory: gigabytes = 4 } = navigator as Navigator & {
    deviceMemory?: number;
  };
  return cores > 2 && gigabytes >= 3;
};

const whole = (event: PlayEvent, { script, builds }: PlannedPlay): PlayScript => ({
  ...script,
  event,
  actors: script.actors.map((actor, i) => {
    const build = builds[i];
    return build ? { ...actor, movement: currentMovement(build as BodyMeasurements) } : actor;
  }),
});

export class WorkerPlanner implements PlayPlanner {
  private worker: Worker | null = null;
  private ready = false;
  private asked = 0;
  private readonly waiting = new Map<
    number,
    { event: PlayEvent; done: (script: PlayScript | null) => void }
  >();

  /** Loads the worker, and readies these players' bodies in it. */
  start(bodies: BodyMeasurements[]): void {
    if (this.worker || typeof Worker === "undefined" || !hasRoom()) return;
    try {
      this.worker = new Worker(new URL("./planPlays.worker.ts", import.meta.url), {
        type: "module",
      });
      this.worker.onmessage = ({ data }: MessageEvent<FromPlanner>) => this.hear(data);
      // Also when its file can't be loaded, or is of another version and gone from the server.
      this.worker.onerror = ({ message }) => this.giveUp(message || "The worker didn't start");
      this.worker.onmessageerror = () => this.giveUp("The worker's answer couldn't be read");
      this.worker.postMessage({ bodies } satisfies Prepare);
    } catch (error) {
      this.giveUp(error);
    }
  }

  plan(event: PlayEvent, options: PlanOptions): Promise<PlayScript | null> | null {
    const { worker } = this;
    if (!worker || !this.ready) return null;
    const id = ++this.asked;
    try {
      worker.postMessage({ id, event, options, gearFalls: canFall() } satisfies PlanPlay);
    } catch (error) {
      this.giveUp(error);
      return null;
    }
    return new Promise((done) => this.waiting.set(id, { event, done }));
  }

  /** Everything still asked for is left to the page. */
  close(): void {
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    for (const { done } of this.waiting.values()) done(null);
    this.waiting.clear();
  }

  private giveUp(reason: unknown): void {
    appLog.warn("Plays are planned on the page from now on:", reason);
    this.close();
  }

  private hear(message: FromPlanner): void {
    if ("ready" in message) {
      this.ready = true;
      return;
    }
    const asked = this.waiting.get(message.id);
    if (!asked) return;
    this.waiting.delete(message.id);
    if ("failed" in message) {
      appLog.warn("The worker could not plan a play:", message.failed);
      asked.done(null);
    } else asked.done(whole(asked.event, message));
  }
}
