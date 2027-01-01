import { expect, it, vi } from "vitest";

import { initializeDevice, verifyDevice } from "./previewDevice";

function setup() {
  const pending = Promise.withResolvers<void>();
  const device = {
    limits: { maxTextureDimension2D: 8192 },
    lost: pending.promise,
    pushErrorScope: vi.fn(),
    popErrorScope: vi.fn(async (): Promise<{ message: string } | null> => null),
    queue: { onSubmittedWorkDone: vi.fn(async () => {}) },
  };
  const renderer = {
    backend: { isWebGPUBackend: true, device },
    info: { render: { drawCalls: 120, triangles: 24000 } },
  };
  const canvas = { getContext: vi.fn((): object | null => ({})) };
  const lost = vi.fn();
  const abort = new AbortController();
  const start = () => verifyDevice(renderer, canvas, abort.signal, lost);
  return { start, device, renderer, canvas, lost, abort, pending };
}

it("refuses Three's GL backend and a missing native canvas even after init resolves", () => {
  const { start, renderer, canvas, device } = setup();
  renderer.backend.isWebGPUBackend = false;
  expect(start).toThrow("WebGPU did not initialize");
  renderer.backend.isWebGPUBackend = true;
  canvas.getContext.mockReturnValue(null);
  expect(start).toThrow("WebGPU did not initialize");
  expect(device.pushErrorScope).not.toHaveBeenCalled();
});

it("does not report an invalid shader or the screen pass alone as a stadium", async () => {
  const { start, device } = setup();
  device.popErrorScope.mockResolvedValueOnce({ message: "bad shader" });
  await expect(start().verify()).rejects.toThrow("bad shader");
  expect(device.queue.onSubmittedWorkDone).not.toHaveBeenCalled();
  const empty = setup();
  empty.renderer.info.render = { drawCalls: 2, triangles: 2 };
  await expect(empty.start().verify()).rejects.toThrow("No stadium frame");
});

it("requires queue completion and rechecks cancellation before reporting ready", async () => {
  const { start, device, abort } = setup();
  const { verify } = start();
  expect(device.pushErrorScope).toHaveBeenCalledWith("validation");
  device.queue.onSubmittedWorkDone.mockImplementationOnce(async () => abort.abort());
  await expect(verify()).rejects.toMatchObject({ name: "AbortError" });
});

it("retains the loss notification after the rehearsal completes", async () => {
  const { start, pending, lost } = setup();
  await start().verify();
  expect(lost).not.toHaveBeenCalled();
  pending.resolve();
  await pending.promise;
  expect(lost).toHaveBeenCalledTimes(1);
});

it("checks the first live submission separately and captures its own draw counts", async () => {
  const { start, device, renderer } = setup();
  const { verify, beginLive, maxSide } = start();
  expect(maxSide).toBe(8192);
  await verify();
  const complete = beginLive();
  expect(beginLive()).toBeUndefined();
  expect(device.pushErrorScope).toHaveBeenCalledTimes(2);
  renderer.info.render.triangles = 1;
  const result = complete?.();
  renderer.info.render.triangles = 2000;
  await expect(result).rejects.toThrow("No stadium frame");
});

it.each(["validation", "queue"])(
  "cancels a stalled %s wait and removes its listener",
  async (step) => {
    const { start, device, abort } = setup();
    const validating = Promise.withResolvers<null>();
    const queued = Promise.withResolvers<void>();
    if (step === "validation") device.popErrorScope.mockReturnValueOnce(validating.promise);
    else device.queue.onSubmittedWorkDone.mockReturnValueOnce(queued.promise);
    const remove = vi.spyOn(abort.signal, "removeEventListener");
    const check = start().verify();
    await Promise.resolve();
    await Promise.resolve();
    if (step === "queue") expect(device.queue.onSubmittedWorkDone).toHaveBeenCalledOnce();
    abort.abort();
    // Leave the native call unsettled. A timeout must free the scene immediately.
    const result = await Promise.race([
      check.catch((e: unknown) => e),
      new Promise((resolve) => setTimeout(resolve, 0)),
    ]);
    expect(result).toMatchObject({ name: "AbortError" });
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    validating.resolve(null);
    queued.resolve();
  },
);

it.each(["resolve", "reject"])("retires a pending init even on a late %s", async (late) => {
  const abort = new AbortController();
  const remove = vi.spyOn(abort.signal, "removeEventListener");
  const pending = Promise.withResolvers<void>();
  const dispose = vi.fn();
  const init = initializeDevice(() => pending.promise, abort.signal, dispose);
  abort.abort();
  await expect(init).rejects.toBe(abort.signal.reason);
  expect(dispose).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  if (late === "resolve") pending.resolve();
  else pending.reject(new Error("The old adapter stopped responding"));
  await Promise.resolve();
  expect(dispose).toHaveBeenCalledOnce();
});

it("hands off disposal after successful init", async () => {
  const abort = new AbortController();
  const dispose = vi.fn();
  await initializeDevice(async () => {}, abort.signal, dispose);
  abort.abort();
  expect(dispose).not.toHaveBeenCalled();
});
