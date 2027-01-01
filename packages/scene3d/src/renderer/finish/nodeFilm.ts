import { CustomToneMapping } from "three";
import { exp, max, mix, pow, step, vec3 } from "three/tsl";
import type { Node, WebGPURenderer } from "three/webgpu";

// The r188 node library does not use ShaderChunk.CustomToneMapping. Apply
// finish/filmCurve's linear-light power and highlight knee before sRGB output.
export function installFilm(renderer: WebGPURenderer) {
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
