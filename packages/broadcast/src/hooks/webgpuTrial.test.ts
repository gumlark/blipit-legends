import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { track } from "../analytics/events";
import { chooseWebGPU, offersWebGPU, useWebGPUTrial } from "./webgpuTrial";

vi.mock("../analytics/events", () => ({ track: vi.fn<typeof track>() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("offers WebGPU only with a secure adapter API and never requests a device here", () => {
  const requestAdapter = vi.fn<() => Promise<null>>();
  vi.stubGlobal("isSecureContext", false);
  vi.stubGlobal("navigator", { gpu: { requestAdapter } });
  expect(offersWebGPU()).toBe(false);
  vi.stubGlobal("isSecureContext", true);
  expect(offersWebGPU()).toBe(true);
  expect(requestAdapter).not.toHaveBeenCalled();
  vi.stubGlobal("navigator", {});
  expect(offersWebGPU()).toBe(false);
});

it("keeps WebGL available if reading GPU capabilities throws", () => {
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", {
    get gpu() {
      throw new Error("Unavailable");
    },
  });
  expect(offersWebGPU()).toBe(false);
});

it("works without browser storage and broadcasts explicit choices", () => {
  vi.stubGlobal("sessionStorage", {
    getItem() {
      throw new Error("Unavailable");
    },
  });
  const { result, unmount } = renderHook(useWebGPUTrial);
  expect(result.current).toBe(false);
  act(() => chooseWebGPU(true));
  expect(result.current).toBe(true);
  expect(track).toHaveBeenCalledWith("broadcast_renderer", {
    action: "selected",
    renderer: "webgpu",
  });
  act(() => chooseWebGPU(false));
  expect(result.current).toBe(false);
  expect(track).toHaveBeenLastCalledWith("broadcast_renderer", {
    action: "selected",
    renderer: "webgl",
  });
  unmount();
});
