import { expect, it, vi } from "vitest";

import { verifyDevice } from "./previewDevice";

function setup() {
  const pending = Promise.withResolvers<void>();
  const device = {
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
  await expect(start()()).rejects.toThrow("bad shader");
  expect(device.queue.onSubmittedWorkDone).not.toHaveBeenCalled();
  const empty = setup();
  empty.renderer.info.render = { drawCalls: 2, triangles: 2 };
  await expect(empty.start()()).rejects.toThrow("No stadium frame");
});

it("requires queue completion and rechecks cancellation before reporting ready", async () => {
  const { start, device, abort } = setup();
  const verify = start();
  expect(device.pushErrorScope).toHaveBeenCalledWith("validation");
  device.queue.onSubmittedWorkDone.mockImplementationOnce(async () => abort.abort());
  await expect(verify()).rejects.toMatchObject({ name: "AbortError" });
});

it("retains the loss notification after the rehearsal completes", async () => {
  const { start, pending, lost } = setup();
  await start()();
  expect(lost).not.toHaveBeenCalled();
  pending.resolve();
  await pending.promise;
  expect(lost).toHaveBeenCalledTimes(1);
});
