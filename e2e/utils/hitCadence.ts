import type { Locator } from "@playwright/test";

// Only available on the local dev server. Never expose a game or its clock in a public build.
interface Coverage {
  scene: {
    render: (frame: Frame | null, camera: string, dt: number, passed?: number) => void;
    camera: { fov: number };
    stats: () => { quality: string; calls: number; triangles: number };
  };
}

interface Frame {
  time: number;
  replaying: boolean;
  until?: number;
  rate: number;
  script: {
    event: {
      seq: number;
      kind: string;
      outcome?: string;
      result?: string | null;
      contact?: string | null;
    };
    hit: { toward: string } | null;
    thrownAt?: number;
  };
}

/** Compare draw completions in the same live play, including the first frame after contact.
 * No GPU fences, screenshots, logging or input while timing the shot. */
export const hitCadence = (canvas: Locator) =>
  canvas.evaluate(async (node: HTMLCanvasElement) => {
    const debug = (window as Window & { broadcastDebug?: Coverage }).broadcastDebug;
    if (!debug) throw Error("Use the local Vite dev server for hit timing");
    const { scene } = debug;
    const render = scene.render;
    const size = [node.width, node.height, node.clientWidth, node.clientHeight];
    const gaps: number[] = [];
    let last = 0;
    let before = 0;
    let interrupted = document.hidden;
    const interrupt = () => {
      interrupted = true;
    };
    document.addEventListener("visibilitychange", interrupt);
    let narrow = Infinity,
      wide = 0,
      calls = 0,
      triangles = 0;
    let play:
      | {
          seq: number;
          result: string;
          toward: string;
          contact?: string | null;
          camera: string;
          rate: number;
        }
      | undefined;
    let timer: number | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        timer = window.setTimeout(() => reject(Error("No ball in play")), 60000);
        scene.render = function (frame, camera, dt, passed) {
          render.call(this, frame, camera, dt, passed);
          const now = performance.now();
          if (
            interrupted ||
            !node.isConnected ||
            node.width !== size[0] ||
            node.height !== size[1]
          ) {
            reject(Error("Hidden, replaced or resized canvas"));
            return;
          }
          if (!frame || frame.replaying || frame.until !== undefined || !dt) return;
          const { hit, event, thrownAt } = frame.script;
          if (play && event.seq !== play.seq)
            return reject(Error("The play ended during the sample"));
          if (
            !hit ||
            event.kind !== "pitch" ||
            event.outcome !== "in_play" ||
            !event.result ||
            thrownAt === undefined
          )
            return;
          if (!play) {
            play = {
              seq: event.seq,
              result: event.result,
              contact: event.contact,
              toward: hit.toward,
              camera,
              rate: frame.rate,
            };
          }
          if (frame.time < thrownAt) {
            before = scene.camera.fov;
            last = now;
            return;
          }
          if (last) gaps.push(now - last);
          last = now;
          const stats = scene.stats();
          narrow = Math.min(narrow, scene.camera.fov);
          wide = Math.max(wide, scene.camera.fov);
          calls = Math.max(calls, stats.calls);
          triangles = Math.max(triangles, stats.triangles);
          if (frame.time >= thrownAt + 3) resolve();
        };
      });
    } finally {
      document.removeEventListener("visibilitychange", interrupt);
      window.clearTimeout(timer);
      scene.render = render;
    }
    if (
      !play ||
      !before ||
      gaps.length < 10 ||
      node.clientWidth !== size[2] ||
      node.clientHeight !== size[3]
    )
      throw Error("Incomplete play");
    const sorted = gaps.slice().sort((a, b) => a - b);
    return {
      play,
      size,
      quality: scene.stats().quality,
      before,
      narrow,
      wide,
      calls,
      triangles,
      intervals: gaps.length,
      fps: (1000 * gaps.length) / gaps.reduce((total, ms) => total + ms, 0),
      medianMs: sorted[Math.ceil(sorted.length / 2) - 1],
      p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
      maxMs: sorted.at(-1),
      over100ms: gaps.filter((ms) => ms > 100).length,
    };
  });
