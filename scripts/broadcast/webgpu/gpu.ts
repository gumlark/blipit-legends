import { installFilm } from "@blipit/scene3d/renderer/finish/nodeFilm";
import { PMREMGenerator, WebGPURenderer } from "three/webgpu";

import { midfield, type Capture } from "./lighting";

export { contactNodes } from "@blipit/scene3d/renderer/scene/contactNodes";
export { sewnBall } from "@blipit/scene3d/renderer/scene/sewnBall";

export async function initialize(mode: string, lost: (error: unknown) => void) {
  const renderer = new WebGPURenderer({ antialias: true, forceWebGL: mode === "forced" });
  renderer.onError = (info: unknown) => {
    const reason = info && typeof info === "object" && "message" in info ? info.message : info;
    queueMicrotask(() => lost("Graphics error · " + String(reason)));
  };
  renderer.onDeviceLost = (info) => lost("Graphics device lost · " + info.message);
  try {
    installFilm(renderer);
    await renderer.init();
    const backend = renderer.backend as {
      isWebGPUBackend?: boolean;
      device?: { adapterInfo?: { vendor: string; architecture: string; description: string } };
    };
    if (mode === "gpu" && !backend.isWebGPUBackend)
      throw Error("Three.js could not initialize WebGPU");
    const info = backend.device?.adapterInfo;
    const capture: Capture = (scene) => {
      const generator = new PMREMGenerator(renderer);
      try {
        return generator.fromScene(scene, 0.02, 0.5, 600, { position: midfield, size: 128 });
      } finally {
        generator.dispose();
      }
    };
    return {
      renderer,
      capture,
      backend: backend.isWebGPUBackend ? "WebGPU" : "Three.js WebGL 2 backend",
      adapter: info && {
        vendor: info.vendor,
        architecture: info.architecture,
        description: info.description,
      },
    };
  } catch (error) {
    void renderer.dispose().catch(console.warn);
    throw error;
  }
}
