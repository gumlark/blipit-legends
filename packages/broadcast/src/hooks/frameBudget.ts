import type { CameraChoice } from "../components/settings";
import type { BroadcastScene, SceneFrame } from "../renderer/scene/BroadcastScene";

const PERIOD = 1000 / 30;
/** Animation timestamps can be rounded to whole milliseconds. */
const SLACK = 1;

interface Picture {
  camera: CameraChoice;
  frame: SceneFrame | null;
  still: boolean;
}

interface Tick extends Picture {
  now: number;
  scene: BroadcastScene;
  building: boolean;
  /** Playing a clip or feeding the floating window. */
  continuous: boolean;
}

/** Limits submissions only. The director advances on every tick, even between pictures. */
export class FrameBudget {
  private previous: Picture | null = null;
  private due = 0;

  reset(): void {
    this.previous = null;
  }

  shouldDraw({ now, scene, camera, frame, still, building, continuous }: Tick): boolean {
    if (continuous || camera === "free" || scene.interactive || (!still && !scene.manualLow)) {
      this.reset();
      return true;
    }

    const last = this.previous;
    const same =
      !building &&
      !scene.needsFrame &&
      last?.camera === camera &&
      last.still === still &&
      last.frame?.script === frame?.script &&
      last.frame?.rate === frame?.rate &&
      last.frame?.shownAgain === frame?.shownAgain;
    if (same && (still ? last.frame?.time === frame?.time : now + SLACK < this.due)) return false;

    // Keep the cadence through jitter. Never queue catch-up pictures after a stall.
    this.due = same && !still && now - this.due < PERIOD ? this.due + PERIOD : now + PERIOD;
    this.previous = { camera, frame, still };
    return true;
  }
}
