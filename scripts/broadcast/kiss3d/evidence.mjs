import { acceleration } from "./contract.mjs";

let instance = 0;
// Each new drawing surface has an independent lifetime. The observer can distinguish
// a replacement from repeated reads of the same frame, even at a paused clock.
export function evidenceFor(element, info, phase) {
  const lifetime = performance.timeOrigin + "-" + ++instance;
  let serial = 0;
  return (clock, canvas, proof = {}) => {
    element.dataset.frame = JSON.stringify({
      ...proof,
      ...info,
      ...clock,
      width: canvas.width,
      height: canvas.height,
      atMs: performance.timeOrigin + performance.now(),
      phase,
      token: lifetime + "/" + ++serial,
      frame: serial,
    });
  };
}

// Snapshot before the async handoff. The Director may have advanced by callback time.
export function frameClock(sample, contactOf) {
  const contact = sample ? contactOf(sample.script) : Infinity;
  return {
    seq: sample?.script.event.seq ?? null,
    time: sample?.time ?? null,
    replaying: sample?.replaying ?? false,
    contactSec: Number.isFinite(contact) ? contact : null,
  };
}

export function fallbackEvidence(renderer, contactOf) {
  const gl = renderer.getContext();
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const adapter = String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  const write = evidenceFor(
    renderer.domElement,
    {
      requested: "Kiss3d WebGPU",
      backend: "WebGL2",
      adapter,
      acceleration: acceleration(adapter),
    },
    "draw-return",
  );
  return (sample) => {
    if (!gl.isContextLost()) write(frameClock(sample, contactOf), renderer.domElement);
  };
}
