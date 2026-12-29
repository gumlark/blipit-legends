import * as React from "react";

import { sendEvent } from "@shared/utils/analytics";
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { openVisit } from "../analytics/visit";
import { GraphicsLost } from "../downloadProblem";
import { setPageOutdated } from "../offline/pageVersion";
import { BroadcastScene } from "../renderer/scene/BroadcastScene";
import { teamLooks } from "../renderer/scene/teamLooks";
import { useBroadcastScene } from "./useBroadcastScene";

vi.mock("../offline/fetchCode", () => ({ fetchCode: async () => {} }));
vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

it("reports graphics lost while loading once, though loading fails as well", async () => {
  const error = new GraphicsLost("WebGL context lost");
  vi.spyOn(BroadcastScene, "create").mockImplementation(async ({ onContextLost }) => {
    onContextLost();
    throw error;
  });
  setPageOutdated(true);
  const host = document.body.appendChild(document.createElement("canvas"));
  const options = {
    canvas: { current: host },
    settings: { watching: "tv", quality: "low", renderScale: 100 },
    timeOfDay: "day",
    looks: teamLooks(makeState()),
    identity: "park",
    state: () => makeState(),
  } as unknown as Parameters<typeof useBroadcastScene>[0];
  const { result, unmount } = renderHook(() => {
    // BroadcastGate opens the TV visit before the scene's effects run.
    React.useLayoutEffect(openVisit, []);
    return useBroadcastScene(options);
  });
  // All of the 3D code is imported for real, which a busy machine takes a while over.
  await waitFor(() => expect(result.current.phase).toBe("failed"), { timeout: 20_000 });
  // A new version is out, but that isn't why the picture went away.
  expect(result.current).toMatchObject({ needsUpdate: false });
  await Promise.resolve();
  expect(vi.mocked(sendEvent).mock.calls.filter(([name]) => name === "broadcast_failed")).toEqual([
    [
      "broadcast_failed",
      { reason: "graphics_lost", quality: "low", resolution: 100, loaded: 0, stage: "loading" },
    ],
  ]);
  unmount();
  host.remove();
  expect(vi.mocked(sendEvent).mock.calls.map(([name]) => name)).toEqual([
    "broadcast_opened",
    "broadcast_failed",
    "broadcast_closed",
  ]);
}, 300_000);
