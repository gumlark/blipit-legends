import { identity } from "./contract.mjs";
import { latestOnly } from "./flight.mjs";
import { stream } from "./stream.mjs";

// Winit changes html/body styles and owns a global event loop. Only this same-origin
// child hosts its canvas. The original TV surface still owns input and the Director.
export function attach(renderer, signal, report, recover) {
  const host = renderer.domElement;
  if (!window.isSecureContext || !navigator.gpu) throw Error("No WebGPU");
  const src = new URL("./pkg/first_base.js", import.meta.url);
  if (src.origin !== location.origin) throw Error("Unexpected bindings origin");
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.title = "Live TV · Kiss3d";
  frame.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;border:0;opacity:0;pointer-events:none";
  let stopped = false,
    presented = false;
  const deadline = window.setTimeout(() => fail(Error("Kiss3d startup timeout")), 30000);
  function dispose() {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(deadline);
    queue.close();
    frame.onload = null;
    frame.remove();
  }
  function fail(error) {
    if (stopped) return;
    dispose();
    if (!signal.aborted) recover(error);
  }
  let ready;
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
          win.addEventListener("error", fail);
          win.addEventListener("unhandledrejection", fail);
          const wasm = await win.bindings;
          await wasm.default();
          if (stopped) return;
          const tv = await wasm.live(width, height, dpr);
          const info = identity(tv.adapter());
          resolve({ tv, info, pack: stream(tv, renderer) });
        } catch (error) {
          reject(error);
        }
      };
      frame.srcdoc = `<!doctype html><style>body{margin:0}canvas{pointer-events:none;transform-origin:0 0;width:${width / dpr}px!important;height:${height / dpr}px!important}</style>
        <canvas id="canvas" width="${width}" height="${height}"></canvas>
        <script>
         const surface=document.querySelector('canvas');
         new ResizeObserver(()=>surface.style.transform='scale('+innerWidth*${dpr / width}+','+innerHeight*${dpr / height}+')').observe(document.documentElement);
         window.bindings=import(${JSON.stringify(src.href)});
        </script>`;
      host.after(frame);
    });
  }
  const queue = latestOnly(async ({ scene, camera, clock }) => {
    const { tv, info, pack } = ready;
    const { args, proof } = pack(scene, camera);
    await tv.draw(...args);
    if (stopped) return;
    const canvas = frame.contentDocument.getElementById("canvas");
    if (!canvas.width || !canvas.height) throw Error("Missing Kiss3d surface");
    const evidence = { ...clock, ...proof, width: canvas.width, height: canvas.height, ...info };
    frame.dataset.frame = JSON.stringify(evidence);
    if (!presented) {
      presented = true;
      window.clearTimeout(deadline);
      frame.style.opacity = "1";
      report(
        "Kiss3d · WebGPU · " +
          (info.acceleration === "software" ? "software" : "hardware unverified") +
          " · preview",
      );
    }
  }, fail);
  let latest;
  let started = false;
  signal.addEventListener("abort", dispose, { once: true });
  return {
    draw(scene, camera, sample) {
      if (stopped) return false;
      latest = {
        scene,
        camera,
        clock: sample
          ? { seq: sample.script.event.seq, time: sample.time, replaying: sample.replaying }
          : null,
      };
      if (ready) queue.offer(latest);
      else if (!started) {
        started = true;
        void open()
          .then((result) => {
            if (stopped) return;
            ready = result;
            queue.offer(latest);
          })
          .catch(fail);
      }
      return presented;
    },
    dispose,
  };
}
