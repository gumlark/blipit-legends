import { sendEvent } from "@shared/utils/analytics";
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { fetchCode } from "../offline/fetchCode";
import { openPreview } from "../renderer/previewTV";
import { BroadcastScene } from "../renderer/stadium";
import { useBroadcastScene } from "./useBroadcastScene";

vi.mock("./webgpuTrial", () => ({
  offersWebGPU: () => true,
  useWebGPUTrial: () => true,
}));
vi.mock("@feat/gameplay/context/gamePlace", () => ({
  useGamePlace: () => ({ leadsTo: "home" }),
}));
vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn<typeof sendEvent>() }));
vi.mock("../renderer/previewTV", () => ({ openPreview: vi.fn<typeof openPreview>() }));
vi.mock("../renderer/stadium", () => ({
  BroadcastScene: { create: vi.fn<typeof BroadcastScene.create>() },
}));
vi.mock("../offline/fetchCode", () => ({ fetchCode: vi.fn<typeof fetchCode>() }));

it("reports a shared download failure without trying another renderer", async () => {
  vi.mocked(fetchCode).mockRejectedValueOnce(new Error("Failed to fetch"));
  const canvas = { current: document.body.appendChild(document.createElement("canvas")) };
  const view = renderHook(useBroadcastScene, {
    initialProps: {
      canvas,
      settings: { quality: "high", watching: "tv" },
      looks: [],
      identity: "park",
      state: vi.fn(),
    } as unknown as Parameters<typeof useBroadcastScene>[0],
  });
  try {
    await waitFor(() => expect(view.result.current.phase).toBe("failed"));
    expect(fetchCode).toHaveBeenCalledOnce();
    expect(openPreview).not.toHaveBeenCalled();
    expect(BroadcastScene.create).not.toHaveBeenCalled();
    expect(sendEvent).not.toHaveBeenCalledWith("broadcast_renderer", expect.anything());
  } finally {
    view.unmount();
    canvas.current.remove();
  }
});
