import { contactOf } from "@blipit/scene3d/timeline/contact";
import { PCFShadowMap, PerspectiveCamera, SRGBColorSpace, Vector2, Vector3 } from "three";

import { checkSample, checkSize, endFrame, firstFrame, shotFor, widths } from "./clip.mjs";
import { validate } from "./comparison.mjs";
import { record, sample } from "./fixture";
import { contactNodes, initialize, sewnBall } from "./gpu";
import { createScene, loadAssets } from "./scene";

type Mode = "gpu" | "forced";
type Presentation = { getCurrentTexture(): { width: number; height: number } };

// This standalone entry never opens the live comparison or constructs a second renderer.
export async function prepare(mode: Mode, ceiling: number) {
  if ((mode !== "gpu" && mode !== "forced") || !widths.includes(ceiling))
    throw Error("Invalid clip backend or resolution");
  const fixture = await record();
  validate((moment, offset) => sample(fixture, moment, offset));
  for (let i = firstFrame; i < endFrame; i++) {
    const { moment, offset } = shotFor(i);
    const { script, tick } = fixture[moment];
    const time = contactOf(script) + (tick + offset) / 50;
    const windows = moment === "bounce" ? [] : fixture.actors.map((actor) => actor.visible);
    checkSample(moment, tick, fixture.force.tick, time, script.duration, windows);
    if (!script.ball.some((part) => time >= part.t0 && time <= part.t1))
      throw Error("Missing ball segment at frame " + i);
  }
  const assets = await loadAssets();
  let failure: Error | undefined;
  const lost = (reason: unknown) => {
    failure ??= new Error(String(reason));
  };
  const { renderer, backend, adapter, capture } = await initialize(mode, lost);
  const canvas = renderer.domElement;
  const context = renderer.getContext();
  const gl = context instanceof WebGL2RenderingContext ? context : undefined;
  const gpu =
    !gl && context && typeof context === "object" && "getCurrentTexture" in context
      ? (context as Presentation)
      : undefined;
  const backendInfo = renderer.backend as {
    isWebGPUBackend?: boolean;
    isWebGLBackend?: boolean;
    device?: {
      limits: { maxTextureDimension2D: number };
      adapterInfo?: { isFallbackAdapter?: boolean };
      queue: { onSubmittedWorkDone(): Promise<void> };
    };
  };
  const device = backendInfo.device;
  const assertHealthy = () => {
    if (failure) throw failure;
    if (
      mode === "gpu"
        ? !gpu || !device || !backendInfo.isWebGPUBackend
        : !gl || !backendInfo.isWebGLBackend || gl.isContextLost()
    )
      throw Error("Backend mismatch or lost graphics device");
  };
  assertHealthy();
  const debug = gl?.getExtension("WEBGL_debug_renderer_info");
  const graphics = gl
    ? {
        renderer: gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
        vendor: gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR),
      }
    : { ...adapter, isFallbackAdapter: device?.adapterInfo?.isFallbackAdapter };
  const max = gl
    ? Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE))
    : device!.limits.maxTextureDimension2D;
  const width = widths.find((w) => w <= ceiling && w <= max);
  if (!width) throw Error("No supported native comparison resolution");
  const height = (width * 9) / 16;
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const camera = new PerspectiveCamera(27, width / height, 0.05, 200);
  const scene = createScene(fixture, assets, capture, { ball: sewnBall, contact: contactNodes });
  const buffer = new Vector2();
  let expected = firstFrame;
  return {
    info: {
      mode,
      backend,
      graphics,
      width,
      height,
      ceiling,
      max,
      quality: "medium",
      camera: { fov: 27, near: 0.05, far: 200 },
      seed: 37,
      pitchNo: 254,
      playSeq: fixture.catch.seq,
      bounceSeq: fixture.bounce.seq,
      scope:
        "Reduced field, two actors except bounce, simplified materials and sky. No crowd, broadcast finish, live feed, zone or overlays.",
    },
    async frame(i: number) {
      if (i !== expected) throw Error("Missing or repeated capture frame");
      assertHealthy();
      const shot = shotFor(i);
      const { j, light, moment, lens, offset } = shot;
      if (j === 0) scene.resetDetail();
      const facts = scene.frame(camera, light, moment, offset, lens, "medium");
      if (j === 0) await renderer.compileAsync(scene.scene, camera);
      renderer.render(scene.scene, camera);
      const native = gl
        ? [gl.drawingBufferWidth, gl.drawingBufferHeight]
        : (() => {
            const { width, height } = gpu!.getCurrentTexture();
            return [width, height];
          })();
      renderer.getDrawingBufferSize(buffer);
      checkSize(width, [native, [buffer.x, buffer.y], [canvas.width, canvas.height]]);
      // Read synchronously before presentation can clear the drawing buffer.
      const png = canvas.toDataURL("image/png");
      if (!png.startsWith("data:image/png;base64,")) throw Error("Missing rendered image");
      if (device) await device.queue.onSubmittedWorkDone();
      if (gl && gl.getError() !== gl.NO_ERROR) throw Error("WebGL error during capture");
      assertHealthy();
      const geometry = scene.describe();
      const projected = new Vector3(...geometry.displayedBall).project(camera);
      const inFrame =
        Math.abs(projected.x) <= 1 &&
        Math.abs(projected.y) <= 1 &&
        projected.z >= (gpu ? 0 : -1) &&
        projected.z <= 1;
      if (j === 60 && moment === "bat" && !geometry.batWorld) throw Error("Missing bat at impact");
      if (j === 60 && moment !== "run" && !inFrame) throw Error("Ball outside anchor framing");
      expected++;
      return {
        png: png.slice(22),
        audit: {
          ...shot,
          ...facts,
          native,
          backend,
          inFrame,
          ballNdc: projected.toArray(),
          eye: camera.position.toArray(),
          quaternion: camera.quaternion.toArray(),
          geometry: j === 0 || j === 60 || j === 119 ? geometry : undefined,
        },
      };
    },
    async finish() {
      assertHealthy();
      if (expected !== endFrame) throw Error("Incomplete capture");
      scene.dispose();
      await renderer.dispose();
    },
  };
}
