import { appLog } from "@shared/utils/logger";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { DEFAULT_BROADCAST_SETTINGS } from "../components/settings";
import { Laundry } from "../renderer/scene/dirt";
import { teamLooks } from "../renderer/scene/teamLooks";
import { useBroadcastScene } from "./useBroadcastScene";

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  create: vi.fn(),
  place: { leadsTo: "home", seasonGameId: undefined as string | undefined },
}));
vi.mock("@feat/gameplay/context/gamePlace", () => ({ useGamePlace: () => mocks.place }));
vi.mock("../offline/fetchCode", () => ({ fetchCode: async () => {} }));
vi.mock("../renderer/stadium", () => ({
  BroadcastScene: { create: mocks.create },
  createBallpark: vi.fn(),
  loadCharacterLibrary: vi.fn(),
}));
vi.mock("../renderer/previewTV", () => ({ openPreview: mocks.open }));

type Options = Parameters<typeof useBroadcastScene>[0];
const host = document.createElement("canvas");
const game = makeState();
const ref = { current: host };
const laundry = new Laundry();
const options = (watching: Options["settings"]["watching"] = "tv"): Options => ({
  canvas: ref,
  settings: { ...DEFAULT_BROADCAST_SETTINGS, watching, quality: "medium" },
  state: () => game,
  looks: teamLooks(game),
  identity: "home",
  timeOfDay: "night",
  reducedMotion: false,
  laundry,
  shirtNumbers: {},
  playerLooks: {},
});
const RESTORING = "[broadcast] WebGPU unavailable, restoring WebGL 2:";
const ready = (backend?: string) => ({ phase: "ready", backend });

beforeEach(() => {
  vi.spyOn(appLog, "error").mockImplementation(() => {});
  document.body.appendChild(host);
  vi.stubGlobal("__WEBGPU_TV_PREVIEW__", true);
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", { gpu: {} });
  mocks.place.seasonGameId = undefined;
  mocks.open.mockReset().mockResolvedValue({ dispose: vi.fn() });
  mocks.create.mockReset().mockImplementation(async () => ({
    dispose: vi.fn(),
    setReducedMotion: vi.fn(),
    setResolution: vi.fn(),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  host.remove();
});

it("keeps release, league and in-park views on the supported picture", async () => {
  for (const kind of ["release", "league", "seat", "eyes"] as const) {
    vi.stubGlobal("__WEBGPU_TV_PREVIEW__", kind !== "release");
    mocks.place.seasonGameId = kind === "league" ? "game" : undefined;
    const { result, unmount } = renderHook(() =>
      useBroadcastScene(options(kind === "seat" || kind === "eyes" ? kind : "tv")),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    if (kind === "release") expect(result.current).not.toHaveProperty("backend");
    else expect(result.current).toMatchObject(ready("WebGL 2"));
    unmount();
  }
  expect(mocks.open).not.toHaveBeenCalled();
});

it("reports the fallback without requesting a device in an insecure context", async () => {
  vi.stubGlobal("isSecureContext", false);
  const { result, unmount } = renderHook(() => useBroadcastScene(options()));
  await waitFor(() => expect(result.current).toMatchObject(ready("WebGL 2 · fallback")));
  expect(mocks.open).not.toHaveBeenCalled();
  unmount();
});

it("replaces a lost device once, using a fresh canvas and the same game inputs", async () => {
  const { result, unmount } = renderHook(() => useBroadcastScene(options()));
  await waitFor(() => expect(result.current).toMatchObject(ready("WebGPU · simplified TV")));
  const lost = mocks.open.mock.calls[0][1];
  act(() => {
    lost("card removed");
    lost("again");
  });
  await waitFor(() => expect(result.current).toMatchObject(ready("WebGL 2 · fallback")));
  const [[gpu], [gl, parts]] = mocks.create.mock.calls;
  expect(gl.canvas).not.toBe(gpu.canvas);
  expect(gl.rosters).toEqual(gpu.rosters);
  expect(gl.looks).toEqual(gpu.looks);
  expect(gl.timeOfDay).toBe(gpu.timeOfDay);
  expect(gl.laundry).toBe(gpu.laundry);
  expect(parts.preview).toBeUndefined();
  act(() => lost("late"));
  expect(appLog.error).toHaveBeenCalledExactlyOnceWith(RESTORING, "card removed");
  expect(mocks.create).toHaveBeenCalledTimes(2);
  unmount();
  expect(host.isConnected).toBe(true);
});

it.each(["init", "rehearsal"])("retries WebGL 2 on %s failure", async (where) => {
  const start = where === "init" ? mocks.open : mocks.create;
  start.mockRejectedValueOnce(new Error(where));
  const { result, unmount } = renderHook(() => useBroadcastScene(options()));
  await waitFor(() => expect(result.current).toMatchObject(ready("WebGL 2 · fallback")));
  expect(mocks.open).toHaveBeenCalledTimes(1);
  expect(appLog.error).toHaveBeenCalledExactlyOnceWith(RESTORING, new Error(where));
  expect(mocks.create.mock.calls.at(-1)?.[1].preview).toBeUndefined();
  unmount();
});

it("disposes a late adapter when a listener has switched to Radio", async () => {
  const device = Promise.withResolvers<{ dispose: () => void }>();
  const dispose = vi.fn();
  mocks.open.mockReturnValueOnce(device.promise);
  const { result, rerender, unmount } = renderHook(useBroadcastScene, { initialProps: options() });
  await waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(1));
  rerender(options("radio"));
  await act(async () => device.resolve({ dispose }));
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(result.current.phase).toBe("sound");
  expect(mocks.create).not.toHaveBeenCalled();
  unmount();
});
