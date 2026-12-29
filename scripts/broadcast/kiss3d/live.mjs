import { contactOf } from "@blipit/scene3d/timeline/contact";
import { evidenceFor, frameClock } from "./evidence.mjs";
import { identity } from "./contract.mjs";
import { latestOnly } from "./flight.mjs";
import { stream } from "./stream.mjs";

// Winit changes html/body styles and owns a global event loop. Only this same-origin
// child hosts its canvas. The original TV surface still owns input and the Director.
export async function attach(renderer, scene, camera, signal, report, recover) {
  const host = renderer.domElement;
  if (!window.isSecureContext || !navigator.gpu) throw Error("No WebGPU");
  // A preview serves the bindings as they are, beside their Wasm (vite.config.ts).
  const bindings = import.meta.env.DEV ? "./pkg/first_base.js" : "/broadcast/kiss3d/first_base.js";
  const src = new URL(bindings, import.meta.url);
  if (src.origin !== location.origin) throw Error("Unexpected bindings origin");
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.title = "Live TV · Kiss3d";
  frame.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;border:0;opacity:0;pointer-events:none";
  const cancelled = Promise.withResolvers();
  let stopped = false;
  const deadline = window.setTimeout(() => fail(Error("Kiss3d startup timeout")), 30000);
  function dispose() {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(deadline);
    queue.close();
    cancelled.reject(Error("Kiss3d closed"));
    frame.onload = null;
    frame.remove();
  }
  function fail(error) {
    if (stopped) return;
    dispose();
    if (!signal.aborted) recover(error);
  }
  let ready, present, paint;
  let stats = { calls: 0, triangles: 0 };
  function open() {
    const width = host.width,
      height = host.height;
    const dpr = window.devicePixelRatio;
    return new Promise((resolve, reject) => {
      frame.onload = async () => {
        try {
          if (stopped) return;
          const win = frame.contentWindow;
          win.kissFailure = fail;
          win.kissSubmitted = () => present?.();
          win.addEventListener("error", fail);
          win.addEventListener("unhandledrejection", fail);
          const wasm = await win.bindings;
          await wasm.default();
          if (stopped) return;
          const tv = await wasm.live(width, height, dpr);
          const info = identity(tv.adapter());
          resolve({
            tv,
            info,
            write: evidenceFor(frame, info, "submitted"),
            pack: stream(tv, renderer),
          });
        } catch (error) {
          reject(error);
        }
      };
      frame.srcdoc = `<!doctype html><style>body{margin:0}canvas{pointer-events:none;transform-origin:0 0;width:${width / dpr}px!important;height:${height / dpr}px!important}</style>
        <canvas id="canvas" width="${width}" height="${height}"></canvas>
        <script>
         window.bindings=import(${JSON.stringify(src.href)});
        </script>`;
      host.after(frame);
    });
  }
  async function submit({ scene, camera, clock, show }, rehearsal = false) {
    const { tv, write, pack } = ready;
    const canvas = frame.contentDocument.getElementById("canvas");
    const { width, height } = host;
    if (!width || !height) throw Error("Missing TV surface");
    if (canvas.width !== width || canvas.height !== height) {
      canvas.style.setProperty("width", width / devicePixelRatio + "px", "important");
      canvas.style.setProperty("height", height / devicePixelRatio + "px", "important");
      tv.resize(width, height);
    }
    canvas.style.transform =
      "scale(" +
      (frame.clientWidth * devicePixelRatio) / width +
      "," +
      (frame.clientHeight * devicePixelRatio) / height +
      ")";
    const { args, proof } = pack(scene, camera, show);
    present = () => {
      if (stopped || rehearsal) return;
      stats = { calls: proof.draws, triangles: proof.triangles };
      write(clock, canvas, proof);
      frame.style.opacity = "1";
      paint?.(canvas);
    };
    try {
      await tv.draw(...args);
    } finally {
      present = undefined;
    }
    if (stopped) return;
    const [bufferWidth, bufferHeight] = tv.buffer_size();
    if (
      !canvas.width ||
      !canvas.height ||
      canvas.width !== bufferWidth ||
      canvas.height !== bufferHeight
    )
      throw Error("Kiss3d surface mismatch");
  }
  const queue = latestOnly(submit, fail);
  signal.addEventListener("abort", dispose, { once: true });
  try {
    ready = await Promise.race([open(), cancelled.promise]);
    await Promise.race([
      submit({ scene, camera, clock: null, show: null }, true),
      cancelled.promise,
    ]);
    signal.throwIfAborted();
    window.clearTimeout(deadline);
    report(
      "Kiss3d · WebGPU · " +
        (ready.info.acceleration === "software" ? "software" : "hardware unverified") +
        " · preview",
    );
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    stats: () => stats,
    setPaint(callback) {
      paint = callback;
    },
    draw(scene, camera, sample, show) {
      if (stopped) return false;
      queue.offer({
        scene,
        camera,
        show,
        clock: frameClock(sample, contactOf),
      });
      return true;
    },
    dispose,
  };
}
