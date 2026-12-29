import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import type { WebGPURenderer } from "three/webgpu";

import { comparison, sequence, timing, validate } from "./comparison.mjs";
import { type Moment, record, sample } from "./fixture";
import { createKey, createScene, height, width } from "./scene";

const controls = document.querySelector("fieldset")!;
const status = document.querySelector<HTMLElement>("[role=status]")!;
const view = document.querySelector("#view")!;
const data = document.querySelector("#data")!;
const select = (name: string) => document.querySelector<HTMLSelectElement>("#" + name)!;
const mode = select("mode");
const message = (error: unknown) => {
  status.textContent = String(error);
};
const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

function surface(renderer: WebGLRenderer | WebGPURenderer, backend: string, adapter?: unknown) {
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // WebGPU changes the camera's clip coordinates. Keep one camera per backend.
  const camera = new PerspectiveCamera(27, width / height, 0.05, 200);
  const key = createKey();
  return {
    renderer,
    camera,
    key,
    backend,
    adapter,
    dispose() {
      key.shadow.dispose();
      void Promise.resolve(renderer.dispose()).catch(console.warn);
    },
  };
}

type Surface = ReturnType<typeof surface>;

async function open(mode: string, lost: (error: unknown) => void) {
  if (mode === "gpu" && (!isSecureContext || !("gpu" in navigator)))
    throw Error("WebGPU unavailable in this context");
  const { WebGPURenderer } = await import("three/webgpu");
  const renderer = new WebGPURenderer({ antialias: true, forceWebGL: mode === "forced" });
  renderer.onError = (info: unknown) => {
    const reason = info && typeof info === "object" && "message" in info ? info.message : info;
    queueMicrotask(() => lost("Graphics error · " + String(reason)));
  };
  renderer.onDeviceLost = (info) => lost("Graphics device lost · " + info.message);
  try {
    await renderer.init();
    const backend = renderer.backend as {
      isWebGPUBackend?: boolean;
      device?: { adapterInfo?: { vendor: string; architecture: string; description: string } };
    };
    if (mode === "gpu" && !backend.isWebGPUBackend)
      throw Error("Three.js could not initialize WebGPU");
    const info = backend.device?.adapterInfo;
    return surface(
      renderer,
      backend.isWebGPUBackend ? "WebGPU" : "Three.js WebGL 2 backend",
      info && {
        vendor: info.vendor,
        architecture: info.architecture,
        description: info.description,
      },
    );
  } catch (error) {
    void renderer.dispose().catch(console.warn);
    throw error;
  }
}

async function main() {
  const fixture = await record();
  validate((moment: Moment, offset: number) => sample(fixture, moment, offset));
  const scene = await createScene(fixture);
  const legacy = new WebGLRenderer({ antialias: true });
  const gl = legacy.getContext();
  const baseline = surface(legacy, "Current WebGL 2", gl.getParameter(gl.RENDERER));
  let active = baseline;
  let run = 0;
  let warning = "";
  const draw = (surface: Surface, offset = Number(select("offset").value)) => {
    const moment = select("moment").value as Moment;
    const light = select("light").value as "day" | "night";
    const facts = scene.frame(surface.camera, surface.key, light, moment, offset);
    surface.renderer.render(scene.scene, surface.camera);
    return {
      ...facts,
      moment,
      light,
      width,
      height,
      backend: surface.backend,
      adapter: surface.adapter,
    };
  };
  // Read pixels only on manual stills, never in a timed cycle. This region can include
  // the glove when the ball is hidden. It is a comparison aid, not a visibility verdict.
  const inspect = (surface: Surface, frame: ReturnType<typeof draw>) => {
    const { camera } = surface;
    const center = new Vector3(...frame.ball).applyMatrix4(camera.matrixWorldInverse);
    const radius = (-BALL_RADIUS * camera.projectionMatrix.elements[5] * height) / (2 * center.z);
    center.applyMatrix4(camera.projectionMatrix);
    const x = ((1 + center.x) * width) / 2,
      y = ((1 - center.y) * height) / 2;
    const side = 2 * Math.ceil(2 * radius);
    if (
      !(
        side > 0 &&
        side <= 256 &&
        x >= side / 2 &&
        y >= side / 2 &&
        x <= width - side / 2 &&
        y <= height - side / 2
      )
    )
      return "Outside sample area";
    const crop = document.createElement("canvas");
    crop.width = crop.height = side;
    const ctx = crop.getContext("2d")!;
    ctx.drawImage(surface.renderer.domElement, Math.round(side / 2 - x), Math.round(side / 2 - y));
    const pixels = ctx.getImageData(0, 0, side, side).data;
    const sum = [0, 0],
      count = [0, 0];
    let clipped = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const d = Math.hypot(
        ((i / 4) % side) + 0.5 - side / 2,
        Math.floor(i / 4 / side) + 0.5 - side / 2,
      );
      const zone = d <= 0.75 * radius ? 0 : d >= 1.25 * radius && d <= 1.9 * radius ? 1 : -1;
      if (zone < 0) continue;
      const luma = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      if (zone === 0 && luma >= 250) clipped++;
      sum[zone] += luma;
      count[zone]++;
    }
    return {
      diameterPx: 2 * radius,
      centerLuma: sum[0] / count[0],
      surroundLuma: sum[1] / count[1],
      nearWhiteFraction: clipped / count[0],
    };
  };
  const show = (surface: Surface, reason?: string) => {
    run++;
    const frame = draw(surface);
    active = surface;
    view.replaceChildren(surface.renderer.domElement);
    if (reason) mode.value = "legacy";
    warning = reason ? reason + " · Using current WebGL 2" : "";
    status.textContent = warning || surface.backend;
    let region;
    try {
      region = inspect(surface, frame);
    } catch {
      region = "Readback unavailable";
    }
    data.textContent = JSON.stringify({ ...frame, region }, null, 2);
  };
  const choose = comparison(baseline, open, show);
  legacy.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    run++;
    controls.disabled = true;
    message("WebGL context lost. Waiting for recovery.");
  });
  legacy.domElement.addEventListener("webglcontextrestored", () => {
    mode.value = "legacy";
    void choose("legacy").then(() => {
      controls.disabled = false;
    }, message);
  });

  const measure = async () => {
    const id = ++run;
    const target = active;
    status.textContent = "Warming up · " + target.backend;
    const intervals: number[] = [];
    let last = 0;
    // Discard the first cycle. Include the interval after the last measured submission.
    for (let i = -45; i <= sequence.length; i++) {
      const now = await nextFrame();
      if (id !== run) return;
      if (i > 0) intervals.push(now - last);
      if (i < sequence.length) draw(target, sequence[(i + sequence.length) % sequence.length]);
      last = now;
    }
    const frame = draw(target);
    data.textContent = JSON.stringify({ ...frame, ...timing(intervals) }, null, 2);
    status.textContent = warning || target.backend;
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && controls.disabled) {
      run++;
      message("Interrupted. Keep this tab visible for a full sample.");
    }
  });
  const action = async (work: () => Promise<void>) => {
    controls.disabled = true;
    try {
      await work();
    } catch (error) {
      if (active !== baseline) {
        mode.value = "legacy";
        await choose("legacy");
      }
      message(error);
    } finally {
      controls.disabled = gl.isContextLost();
    }
  };
  mode.onchange = () => void action(() => choose(mode.value));
  for (const name of ["moment", "light", "offset"])
    select(name).onchange = () => void action(async () => show(active));
  document.querySelector<HTMLButtonElement>("#run")!.onclick = () => void action(measure);
  document.querySelector<HTMLButtonElement>("#save")!.onclick = () => {
    const frame = draw(active);
    const link = document.createElement("a");
    link.download =
      [frame.backend, frame.light, frame.moment, frame.seq, frame.tick].join("-") + ".png";
    link.href = active.renderer.domElement.toDataURL("image/png");
    link.click();
  };
  show(baseline);
  controls.disabled = false;
}

main().catch(message);
