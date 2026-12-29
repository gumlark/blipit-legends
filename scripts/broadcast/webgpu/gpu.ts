import { CustomToneMapping } from "three";
import { type Node, PMREMGenerator, WebGPURenderer } from "three/webgpu";
import { exp, max, mix, pow, step, vec3 } from "three/tsl";

import { midfield, type Capture } from "./lighting";

export { contactNodes } from "@blipit/scene3d/renderer/scene/contactNodes";
export { sewnBall } from "@blipit/scene3d/renderer/scene/sewnBall";

// The r188 node library does not use ShaderChunk.CustomToneMapping. Apply
// finish/filmCurve's linear-light power and highlight knee before sRGB output.
function installFilm(renderer: WebGPURenderer) {
  renderer.library.addToneMapping((rgb, gain) => {
    const color = rgb as Node<"vec3">;
    const exposure = gain as Node<"float">;
    const deep = pow(max(color.mul(exposure), vec3(0)), vec3(1.3)).mul(
      Number((0.18 ** -0.3).toFixed(5)),
    );
    const bent = vec3(1).sub(exp(vec3(0.5).sub(deep).mul(2)).mul(0.5));
    return mix(deep, bent, step(vec3(0.5), deep));
  }, CustomToneMapping);
  renderer.toneMapping = CustomToneMapping;
}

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
