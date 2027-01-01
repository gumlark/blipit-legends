import * as React from "react";

import { sendEvent } from "@shared/utils/analytics";
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { openVisit } from "../analytics/visit";
import { GraphicsLost } from "../downloadProblem";
import { setPageOutdated } from "../offline/pageVersion";
import { teamLooks } from "../renderer/scene/teamLooks";
import { BroadcastScene } from "../renderer/stadium";
import { useLastingScene } from "./useLastingScene";

vi.mock("../renderer/stadium", () => {
  const picture = { create: vi.fn() };
  const parts = { createBallpark: vi.fn(), loadCharacterLibrary: vi.fn() };
  return { BroadcastScene: picture, ...parts } satisfies Record<
    keyof typeof import("../renderer/stadium"),
    unknown
  >;
});
vi.mock("../offline/fetchCode", () => ({ fetchCode: async () => {} }));
vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

it("reports graphics lost while loading once, though loading fails as well", async () => {
  const error = new GraphicsLost("WebGL context lost");
  vi.mocked(BroadcastScene.create).mockImplementation(async ({ onContextLost }) => {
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
  } as unknown as Parameters<typeof useLastingScene>[0];
  const { result, unmount } = renderHook(() => {
    // BroadcastGate opens the TV visit before the scene's effects run.
    React.useLayoutEffect(openVisit, []);
    return useLastingScene(options).status;
  });
  await waitFor(() => expect(result.current.phase).toBe("failed"));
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
});
