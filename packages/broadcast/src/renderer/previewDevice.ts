// Three's public typings omit the native device. Require positive evidence
// before displaying WebGPU, even if Three.init resolved using its GL backend.
interface Device {
  limits: { maxTextureDimension2D: number };
  queue: { onSubmittedWorkDone(): Promise<void> };
  lost: Promise<unknown>;
  pushErrorScope(scope: "validation"): void;
  popErrorScope(): Promise<{ message: string } | null>;
}

/** The adapter request itself is not cancellable. Three's dispose waits for any
 * pending init and releases the backend even when it arrives after recovery. */
export async function initializeDevice(
  start: () => Promise<unknown>,
  signal: AbortSignal,
  dispose: () => void,
) {
  signal.throwIfAborted();
  const stopped = Promise.withResolvers<never>();
  const cancel = () => {
    dispose();
    stopped.reject(signal.reason);
  };
  signal.addEventListener("abort", cancel);
  try {
    await Promise.race([start(), stopped.promise]);
    signal.throwIfAborted();
  } finally {
    signal.removeEventListener("abort", cancel);
  }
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
  const verify = async () => {
    // Snapshot this submission before another live picture resets the counters.
    const { drawCalls, triangles } = renderer.info.render;
    signal.throwIfAborted();
    // Drivers can stop answering either call. Retire this scene even if the
    // native promise never settles, without retaining a listener after success.
    const cancelled = Promise.withResolvers<never>();
    const cancel = () => cancelled.reject(signal.reason);
    signal.addEventListener("abort", cancel);
    try {
      const validation = await Promise.race([device.popErrorScope(), cancelled.promise]);
      signal.throwIfAborted();
      if (validation) throw new Error(validation.message);
      await Promise.race([device.queue.onSubmittedWorkDone(), cancelled.promise]);
      signal.throwIfAborted();
    } finally {
      signal.removeEventListener("abort", cancel);
    }
    // A finish and an output conversion can each draw a full-screen triangle.
    if (drawCalls < 2 || triangles <= 2) throw new Error("No stadium frame submitted");
  };
  let pending = true;
  return {
    maxSide: device.limits.maxTextureDimension2D,
    verify,
    // The rehearsal behind the loading bar is not evidence of a live picture.
    beginLive() {
      if (!pending) return;
      pending = false;
      device.pushErrorScope("validation");
      return verify;
    },
  };
}
