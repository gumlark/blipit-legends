import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import type { BroadcastScene as Scene } from "../renderer/scene/BroadcastScene";
import { BroadcastScene } from "../renderer/scene/BroadcastScene";
import { teamLooks } from "../renderer/scene/teamLooks";
import { PAGE_DEATHS_KEY } from "./pageDeaths";
import { autoQuality } from "./pictureLevel";
import { useBroadcastScene } from "./useBroadcastScene";

vi.mock("../offline/fetchCode", () => ({ fetchCode: async () => {} }));
vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

const mark = () => JSON.parse(localStorage.getItem(PAGE_DEATHS_KEY) ?? "{}").open;

it("marks the picture that is on, and gives a phone a lighter one after losing its graphics", async () => {
  localStorage.clear();
  vi.stubGlobal("navigator", { ...navigator, hardwareConcurrency: 8 });
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  let lose = () => {};
  const create = vi.spyOn(BroadcastScene, "create").mockImplementation(async (options) => {
    lose = options.onContextLost;
    expect(mark()).toMatchObject({ quality: "medium", resolution: 100, stage: "loading" });
    expect(options.trial).toBeDefined();
    return { setReducedMotion() {}, setResolution() {}, dispose() {} } as unknown as Scene;
  });
  const host = document.body.appendChild(document.createElement("canvas"));
  const options = {
    canvas: { current: host },
    settings: { watching: "tv", quality: "auto", renderScale: 100 },
    timeOfDay: "day",
    looks: teamLooks(makeState()),
    identity: "park",
    state: () => makeState(),
  } as unknown as Parameters<typeof useBroadcastScene>[0];
  const { result, unmount } = renderHook(() => useBroadcastScene(options));
  await waitFor(() => expect(result.current.phase).toBe("ready"), { timeout: 20_000 });
  expect(create.mock.calls[0][0]).toMatchObject({ quality: "medium", adaptive: true });
  expect(mark()).toMatchObject({ quality: "medium", loaded: 100, stage: "playing" });

  act(() => lose());
  expect(result.current.phase).toBe("failed");
  expect(mark()).toBeUndefined();
  expect(autoQuality()).toBe("low");
  unmount();
  host.remove();
}, 300_000);
