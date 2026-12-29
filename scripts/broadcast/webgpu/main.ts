import { loadFilm } from "@blipit/scene3d/renderer/finish/filmCurve";
import type { QualityLevel } from "@blipit/scene3d/renderer/types";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import {
  PMREMGenerator,
  PCFShadowMap,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import type { WebGPURenderer } from "three/webgpu";

import type { Lens } from "./camera.mjs";
import {
  comparison,
  cycle,
  review,
  sequence,
  throughContact,
  timing,
  validate,
} from "./comparison.mjs";
import { type Moment, record, sample } from "./fixture";
import { midfield, type Capture, type Light } from "./lighting";
import { loadAssets, createScene, height, width } from "./scene";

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

const pitchReplay = document.querySelector<HTMLButtonElement>("#through")!;
let sceneCount = 0;

function surface(
  renderer: WebGLRenderer | WebGPURenderer,
  backend: string,
  scene: ReturnType<typeof createScene>,
  adapter?: unknown,
) {
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // WebGPU changes the camera's clip coordinates. Keep one camera per backend.
  const camera = new PerspectiveCamera(27, width / height, 0.05, 200);

  return {
    sceneId: ++sceneCount,
    frameCount: 0,
    renderer,
    camera,
    scene,
    backend,
    adapter,
    dispose() {
      scene.dispose();
      void Promise.resolve(renderer.dispose()).catch(console.warn);
    },
  };
}

type Surface = ReturnType<typeof surface>;

async function main() {
  const fixture = await record();
  validate((moment: Moment, offset: number) => sample(fixture, moment, offset));
  const assets = await loadAssets();
  const make = (capture: Capture) => createScene(fixture, assets, capture);
  const legacy = new WebGLRenderer({ antialias: true });
  loadFilm(legacy);
  const gl = legacy.getContext();
  const baseline = surface(
    legacy,
    "Current WebGL 2",
    make((scene) => {
      const generator = new PMREMGenerator(legacy);
      try {
        return generator.fromScene(scene, 0.02, 0.5, 600, { position: midfield, size: 128 });
      } finally {
        generator.dispose();
      }
    }),
    gl.getParameter(gl.RENDERER),
  );

  async function open(mode: string, lost: (error: unknown) => void) {
    if (mode === "gpu" && (!isSecureContext || !("gpu" in navigator)))
      throw Error("WebGPU unavailable in this context");
    const { initialize, sewnBall, contactNodes } = await import("./gpu");
    const { renderer, backend, adapter, capture } = await initialize(mode, lost);
    try {
      const scene = createScene(fixture, assets, capture, {
        ball: sewnBall,
        contact: contactNodes,
      });
      return surface(renderer, backend, scene, adapter);
    } catch (error) {
      void renderer.dispose().catch(console.warn);
      throw error;
    }
  }
  let busy = false;
  let active = baseline;
  let run = 0;
  let warning = "";
  let requested = "legacy";
  const settings = () => ({
    moment: select("moment").value as Moment,
    light: select("light").value as Light,
    lens: select("lens").value as Lens,
    quality: select("quality").value as QualityLevel,
  });
  function render(surface: Surface, shot: ReturnType<typeof settings>, offset: number) {
    const facts = surface.scene.frame(
      surface.camera,
      shot.light,
      shot.moment,
      offset,
      shot.lens,
      shot.quality,
    );
    surface.renderer.render(surface.scene.scene, surface.camera);
    surface.frameCount++;
    return facts;
  }
  const draw = (surface: Surface) => {
    const shot = settings();
    const offset = Number(select("offset").value);
    surface.scene.resetDetail();
    const facts = render(surface, shot, offset);
    const { camera } = surface;
    return {
      ...facts,
      ...shot,
      ...surface.scene.describe(),
      sceneId: surface.sceneId,
      sceneFrame: surface.frameCount,
      offset,
      camera: {
        position: camera.position.toArray(),
        quaternion: camera.quaternion.toArray(),
        fovYDegrees: camera.fov,
        near: camera.near,
        far: camera.far,
        aspect: camera.aspect,
      },
      width,
      height,
      exposure: surface.renderer.toneMappingExposure,
      requested,
      backend: surface.backend,
      adapter: surface.adapter,
    };
  };
  // Read pixels only on manual stills, never in a timed cycle. This region can include
  // the glove when the ball is hidden. It is a comparison aid, not a visibility verdict.
  const inspect = (surface: Surface, frame: ReturnType<typeof draw>) => {
    const { camera } = surface;
    const center = new Vector3(...frame.displayedBall).applyMatrix4(camera.matrixWorldInverse);
    const radius =
      (-BALL_RADIUS * frame.ballScale * camera.projectionMatrix.elements[5] * height) /
      (2 * center.z);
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
  const show = (surface: Surface, reason?: string, pass?: unknown) => {
    run++;
    const frame = draw(surface);
    active = surface;
    view.replaceChildren(surface.renderer.domElement);
    if (reason || (!busy && surface === baseline)) mode.value = "legacy";
    warning = reason ? reason + " · Using current WebGL 2" : "";
    status.textContent = warning || surface.backend;
    let region;
    try {
      region = inspect(surface, frame);
    } catch {
      region = "Readback unavailable";
    }
    pitchReplay.hidden = frame.moment !== "pitch";
    data.textContent = JSON.stringify({ ...frame, region, pass }, null, 2);
  };
  function syncControls() {
    controls.disabled = busy || !choose.usable();
    mode.disabled = !choose.canSwitch();
  }
  const choose = comparison(baseline, open, show, (reason) => {
    run++;
    message(reason);
    syncControls();
  });
  legacy.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    choose.baselineLost();
    syncControls();
  });
  legacy.domElement.addEventListener("webglcontextrestored", () => {
    baseline.scene.resetLight();
    choose.baselineRestored();
    syncControls();
  });
  const replay = async (offsets: readonly number[]) => {
    const id = ++run;
    const target = active;
    const shot = settings();
    const before = target.frameCount;
    const samples: object[] = [];
    target.scene.resetDetail();
    status.textContent = "Reviewing one slow-motion pass · " + target.backend;
    await review(
      offsets,
      nextFrame,
      () => id === run,
      (offset, i) => {
        const facts = render(target, shot, offset);
        if (i === 0 || i === 22 || i === 44 || i === offsets.length - 1) {
          samples.push({
            ...facts,
            i,
            offset,
            sceneFrame: target.frameCount,
            eye: target.camera.position.toArray(),
            quaternion: target.camera.quaternion.toArray(),
            ...target.scene.describe(),
          });
        }
      },
      () => show(target, undefined, { before, offsets, samples }),
    );
  };
  const measure = async () => {
    const id = ++run;
    const target = active;
    const shot = settings();
    const before = target.frameCount;
    target.scene.resetDetail();
    status.textContent = "Warming up · " + target.backend;
    const intervals: number[] = [];
    let last = 0;
    // Discard the first cycle. Include the interval after the last measured submission.
    for (let i = -45; i <= sequence.length; i++) {
      const now = await nextFrame();
      if (id !== run) return;
      if (i > 0) intervals.push(now - last);
      if (i < sequence.length)
        render(target, shot, sequence[(i + sequence.length) % sequence.length]);
      last = now;
    }
    const frame = draw(target);
    data.textContent = JSON.stringify(
      { ...frame, ...timing(intervals), before, warmup: 45, cycleOffsets: cycle },
      null,
      2,
    );
    status.textContent = warning || target.backend;
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && controls.disabled) {
      run++;
      message("Interrupted. Keep this tab visible for a full sample.");
    }
  });
  const action = async (work: () => Promise<void>) => {
    busy = true;
    syncControls();
    try {
      await work();
    } catch (error) {
      if (active !== baseline) choose.failed(error);
      else message(error);
    } finally {
      busy = false;
      syncControls();
    }
  };
  mode.onchange = () => {
    requested = mode.value;
    void action(() => choose(requested));
  };
  for (const name of ["moment", "light", "offset", "lens", "quality"])
    select(name).onchange = () => void action(async () => show(active));
  document.querySelector<HTMLButtonElement>("#replay")!.onclick = () =>
    void action(() => replay(cycle));
  pitchReplay.onclick = () => void action(() => replay(throughContact));
  document.querySelector<HTMLButtonElement>("#run")!.onclick = () => void action(measure);
  document.querySelector<HTMLButtonElement>("#save")!.onclick = () =>
    void action(async () => {
      const frame = draw(active);
      const link = document.createElement("a");
      link.download =
        [
          frame.backend,
          frame.light,
          frame.quality,
          frame.moment,
          frame.lens,
          frame.seq,
          frame.tick,
        ].join("-") + ".png";
      link.href = active.renderer.domElement.toDataURL("image/png");
      link.click();
    });
  show(baseline);
  syncControls();
}

main().catch(message);
