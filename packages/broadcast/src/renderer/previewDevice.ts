// Three's public typings omit the native device. Require positive evidence
// before displaying WebGPU, even if Three.init resolved using its GL backend.
interface Device {
  queue: { onSubmittedWorkDone(): Promise<void> };
  lost: Promise<unknown>;
  pushErrorScope(scope: "validation"): void;
  popErrorScope(): Promise<{ message: string } | null>;
}

/** Start a native validation scope. Finish it after the park and cast rehearse.
 * Submission is only a startup check. The live game has not drawn yet. */
export function verifyDevice(
  renderer: {
    backend: unknown;
    info: { render: { drawCalls: number; triangles: number } };
  },
  canvas: { getContext(kind: "webgpu"): unknown },
  signal: AbortSignal,
  lost: (reason: unknown) => void,
) {
  signal.throwIfAborted();
  const { isWebGPUBackend, device } = renderer.backend as {
    isWebGPUBackend?: boolean;
    device?: Device;
  };
  if (!isWebGPUBackend || !device || !canvas.getContext("webgpu"))
    throw new Error("WebGPU did not initialize");
  // Three ignores intentional device destruction. Also handle it when a
  // developer simulates a loss, except during our own disposal.
  void device.lost.then(lost);
  device.pushErrorScope("validation");
  return async () => {
    const validation = await device.popErrorScope();
    if (validation) throw new Error(validation.message);
    await device.queue.onSubmittedWorkDone();
    signal.throwIfAborted();
    // A finish and an output conversion can each draw a full-screen triangle.
    const { drawCalls, triangles } = renderer.info.render;
    if (drawCalls < 2 || triangles <= 2) throw new Error("No stadium frame submitted");
  };
}
