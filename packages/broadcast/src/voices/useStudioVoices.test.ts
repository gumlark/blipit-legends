import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { PackState } from "../booth/voice/pack";
import { useStudioVoices } from "./useStudioVoices";

const api = vi.hoisted(() => ({
  recorded: vi.fn<() => boolean | null>(),
  choice: vi.fn(),
  update: vi.fn(),
  connection: vi.fn(),
  state: vi.fn<() => PackState>(),
  download: vi.fn(),
  remove: vi.fn(),
  stop: vi.fn(),
  check: vi.fn(),
}));
vi.mock("../booth/recorded/useRecordedBooth", () => ({ useRecordedBooth: api.recorded }));
vi.mock("../components/settings", () => ({
  announcerChoice: () => (api.choice() === "yes" ? "off" : "classic"),
  useBroadcastSettings: () => [{ studioVoices: api.choice() }, api.update],
}));
vi.mock("./connection", () => ({
  canTellWifi: () => true,
  connectionKind: api.connection,
  watchConnection: () => () => {},
}));
vi.mock("./studioVoices", () => ({
  checkStudioVoices: api.check,
  downloadStudioVoices: api.download,
  stopStudioVoices: api.stop,
  studioVoicePack: () => ({ subscribe: () => () => {}, getState: api.state, remove: api.remove }),
}));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
const available = { status: "available", bytes: 100 } as const;

it("stops a legacy download when recordings become available and removes it only on request", () => {
  api.choice.mockReturnValue("yes");
  api.connection.mockReturnValue("wifi");
  api.recorded.mockReturnValue(null);
  api.state.mockReturnValue(available);
  const { result, rerender } = renderHook(useStudioVoices);
  expect(api.recorded).toHaveBeenCalledWith(null);
  expect(api.download).not.toHaveBeenCalled();
  api.choice.mockReturnValue("wifi");
  api.recorded.mockReturnValue(true);
  api.state.mockReturnValue({ status: "downloading", bytes: 100, loaded: 20 });
  rerender();
  expect(api.stop).toHaveBeenCalledOnce();
  expect(api.remove).not.toHaveBeenCalled();
  act(() => result.current.remove());
  expect(api.update).toHaveBeenCalledWith({ studioVoices: "no" });
  expect(api.remove).toHaveBeenCalledOnce();
});

it("resumes the fallback only on Wi-Fi and pauses it on mobile data", () => {
  api.choice.mockReturnValue("ask");
  api.connection.mockReturnValue("metered");
  api.recorded.mockReturnValue(false);
  api.state.mockReturnValue(available);
  const { result, rerender } = renderHook(useStudioVoices);
  act(() => result.current.waitForWifi());
  expect(api.update).toHaveBeenCalledWith({ studioVoices: "wifi" });
  api.choice.mockReturnValue("wifi");
  rerender();
  expect(api.download).not.toHaveBeenCalled();
  api.connection.mockReturnValue("wifi");
  rerender();
  expect(api.download).toHaveBeenCalledOnce();
  api.connection.mockReturnValue("metered");
  api.state.mockReturnValue({ status: "downloading", bytes: 100, loaded: 20 });
  rerender();
  expect(api.stop).toHaveBeenCalledOnce();
  api.state.mockReturnValue({ status: "failed", message: "offline", bytes: 100 });
  rerender();
  expect(api.check).toHaveBeenCalledTimes(2);
});

it("allows a manual download and cancellation even if persistent storage is denied", async () => {
  const persist = vi.fn().mockRejectedValue(new Error("denied"));
  vi.stubGlobal("navigator", { storage: { persist } });
  api.choice.mockReturnValue("ask");
  api.connection.mockReturnValue("unknown");
  api.recorded.mockReturnValue(false);
  api.state.mockReturnValue(available);
  const { result } = renderHook(useStudioVoices);
  await act(async () => result.current.download());
  expect(api.update).toHaveBeenCalledWith({ studioVoices: "yes" });
  expect(persist).toHaveBeenCalledOnce();
  expect(api.download).toHaveBeenCalledOnce();
  act(() => result.current.decline());
  expect(api.update).toHaveBeenLastCalledWith({ studioVoices: "no" });
  expect(api.stop).toHaveBeenCalledOnce();
});
