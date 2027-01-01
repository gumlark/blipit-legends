import { loadRealSwings } from "@blipit/scene3d/motion";
import type { TimeOfDay } from "@blipit/scene3d/renderer/types";
import { sendEvent } from "@shared/utils/analytics";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { BROADCAST_SETTINGS_KEY, useBroadcastSettings } from "../components/settings";
import { fetchCode } from "../offline/fetchCode";
import type { BroadcastScene as Scene } from "../renderer/scene/BroadcastScene";
import { teamLooks } from "../renderer/scene/teamLooks";
import { BroadcastScene } from "../renderer/stadium";
import { useBroadcastScene } from "./useBroadcastScene";
import { offersWebGPU, useWebGPUTrial } from "./webgpuTrial";

vi.mock(import("@blipit/scene3d/motion"), () => ({
  loadRealSwings: vi.fn<typeof loadRealSwings>(async () => {}),
}));
vi.mock("./webgpuTrial", () => ({
  offersWebGPU: vi.fn<typeof offersWebGPU>(() => false),
  useWebGPUTrial: vi.fn<typeof useWebGPUTrial>(() => false),
}));

vi.mock("@feat/gameplay/context/gamePlace", () => ({
  useGamePlace: () => ({ attendance, leadsTo: "home" }),
}));
vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn<typeof sendEvent>() }));
type Open = typeof import("../renderer/previewTV").openPreview;
const preview = vi.hoisted(() =>
  vi.fn<(...args: Parameters<Open>) => Promise<Pick<Awaited<ReturnType<Open>>, "dispose">>>(),
);
vi.mock("../renderer/previewTV", () => ({ openPreview: preview }));
const attendance = { seed: 4, share: 0.75 };
vi.mock("../renderer/stadium", () => {
  const picture = { create: vi.fn() };
  const parts = { createBallpark: vi.fn(), loadCharacterLibrary: vi.fn() };
  return { BroadcastScene: picture, ...parts } satisfies Record<
    keyof typeof import("../renderer/stadium"),
    unknown
  >;
});
vi.mock("../offline/fetchCode", () => ({ fetchCode: vi.fn<typeof fetchCode>() }));

it("builds the park for the time of day the game is played at, not the one in the settings", async () => {
  const setResolution = vi.fn();
  const display = new EventTarget() as MediaQueryList;
  const media = vi.spyOn(window, "matchMedia").mockReturnValue(display);
  const create = vi.mocked(BroadcastScene.create).mockImplementation(
    async () =>
      ({
        dispose: vi.fn(),
        setResolution,
        setReducedMotion: vi.fn(),
      }) as unknown as Scene,
  );
  const canvas = { current: document.body.appendChild(document.createElement("canvas")) };
  const settings = { quality: "low", timeOfDay: "day", renderScale: 75 };
  const at = (timeOfDay: TimeOfDay) =>
    ({
      ...{ canvas, settings, timeOfDay },
      looks: teamLooks(makeState()),
      identity: "park",
      state: () => makeState(),
    }) as unknown as Parameters<typeof useBroadcastScene>[0];
  const { result, rerender, unmount } = renderHook(useBroadcastScene, {
    initialProps: at("night"),
  });
  const built = () => create.mock.calls.map(([{ timeOfDay }]) => timeOfDay);
  await waitFor(() => expect(result.current.phase).toBe("ready"));
  expect(built()).toEqual(["night"]);
  expect(create.mock.calls[0][0].attendance).toEqual(attendance);
  expect(create.mock.calls[0][0].renderScale).toBe(75);
  const night = at("night");
  rerender({ ...night, settings: { ...night.settings, renderScale: 50 } });
  expect(setResolution).toHaveBeenLastCalledWith(50);
  setResolution.mockClear();
  display.dispatchEvent(new Event("change"));
  expect(setResolution).toHaveBeenCalledExactlyOnceWith(50);
  expect(built()).toEqual(["night"]);
  // The next game in the same park is played at another time.
  rerender(at("sunset"));
  await waitFor(() => expect(built()).toEqual(["night", "sunset"]));
  unmount();
  setResolution.mockClear();
  display.dispatchEvent(new Event("change"));
  expect(setResolution).not.toHaveBeenCalled();
  media.mockRestore();
  create.mockReset();
});

describe("a phone that can't carry the picture that was chosen", () => {
  const lost: (() => void)[] = [];
  const open = (
    createNext: () => Promise<Scene>,
    { touch = true, pitchingOnly }: { touch?: boolean; pitchingOnly?: boolean } = {},
  ) => {
    const phone = Object.assign(new EventTarget(), { matches: touch }) as unknown as MediaQueryList;
    vi.spyOn(window, "matchMedia").mockReturnValue(phone);
    const made = () =>
      ({ dispose, setResolution: vi.fn(), setReducedMotion: vi.fn() }) as unknown as Scene;
    const dispose = vi.fn();
    const create = vi.mocked(BroadcastScene.create).mockImplementation(async (options) => {
      lost.push(options.onContextLost);
      options.onProgress?.(0.65, false);
      return create.mock.calls.length === 1 ? made() : createNext();
    });
    const canvas = { current: document.body.appendChild(document.createElement("canvas")) };
    const looks = teamLooks(makeState());
    const rest = {
      canvas,
      looks,
      identity: "park",
      timeOfDay: "day",
      state: () => makeState(),
      pitchingOnly,
    };
    // With the real settings, since giving up changes them.
    const { result } = renderHook(() => {
      const [settings, change] = useBroadcastSettings();
      const options = { ...rest, settings } as unknown as Parameters<typeof useBroadcastScene>[0];
      return { status: useBroadcastScene(options), change };
    });
    return { result, dispose, made, create };
  };
  const saved = () => JSON.parse(localStorage.getItem(BROADCAST_SETTINGS_KEY)!);
  const heavy = { phase: "failed", reason: expect.stringContaining("too heavy") };
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.mocked(BroadcastScene.create).mockReset();
    localStorage.clear();
    lost.length = 0;
  });

  it("opens a pitching-only scene without requesting the swing table", async () => {
    vi.mocked(loadRealSwings).mockClear();
    const { result, create } = open(async () => ({}) as Scene, { pitchingOnly: true });
    await waitFor(() => expect(result.current.status.phase).toBe("ready"));
    expect(create).toHaveBeenCalledOnce();
    expect(loadRealSwings).not.toHaveBeenCalled();
  });

  it("shows the stadium when the optional swing table cannot load", async () => {
    vi.mocked(loadRealSwings).mockClear().mockRejectedValueOnce(new TypeError("offline"));
    const { result, create } = open(async () => ({}) as Scene);
    await waitFor(() => expect(result.current.status.phase).toBe("ready"));
    expect(loadRealSwings).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledOnce();
  });

  it("gives up on one that never comes, and has a lighter one ready", async () => {
    let arrive = (_: Scene) => {};
    const { result, made, dispose, create } = open(
      () => new Promise((resolve) => (arrive = resolve)),
    );
    const phase = () => result.current.status.phase;
    await waitFor(() => expect(phase()).toBe("ready"));
    vi.useFakeTimers();
    act(() => result.current.change({ quality: "high" }));
    await act(() => vi.advanceTimersByTimeAsync(59_000));
    expect(phase()).toBe("loading");
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(result.current.status).toMatchObject(heavy);
    expect(saved()).toMatchObject({ quality: "auto", renderScale: 100 });
    // Too late: nobody is waiting for it, so its memory goes back.
    dispose.mockClear();
    await act(async () => arrive(made()));
    expect(result.current.status).toMatchObject(heavy);
    expect(dispose).toHaveBeenCalledOnce();
    // The lighter settings are for later. Nothing was loaded on the way out.
    expect(create).toHaveBeenCalledTimes(2);

    act(() => result.current.change({ watching: "radio" }));
    act(() => result.current.change({ watching: "tv" }));
    expect(phase()).toBe("loading");
  });

  it("gives up on the first one too, once nothing is left to download", async () => {
    const { result, create } = open(async () => ({}) as Scene);
    let progress = (_: number, _downloading: boolean) => {};
    create.mockImplementation((options) => {
      progress = options.onProgress!;
      return new Promise(() => {});
    });
    await waitFor(() => expect(create).toHaveBeenCalled());
    vi.useFakeTimers();
    const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
    const phase = () => result.current.status.phase;
    // A slow connection may take all the time it needs.
    for (const share of [0.1, 0.2, 0.4]) {
      act(() => progress(share, true));
      await wait(200);
    }
    act(() => progress(0.55, false));
    await wait(50);
    act(() => progress(0.8, false));
    await wait(50);
    // Time in the background doesn't count, and coming back starts the minute over.
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await wait(600);
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await wait(59);
    expect(phase()).toBe("loading");
    await wait(2);
    expect(phase()).toBe("failed");
  });

  it("lets a computer take its time", async () => {
    const { result, create } = open(async () => ({}) as BroadcastScene, { touch: false });
    create.mockImplementation((options) => {
      options.onProgress!(0.8, false);
      return new Promise(() => {});
    });
    await waitFor(() => expect(create).toHaveBeenCalled());
    vi.useFakeTimers();
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await act(() => vi.advanceTimersByTimeAsync(600_000));
    expect(result.current.status.phase).toBe("loading");
  });

  it("has a lighter one ready when the phone takes its graphics away", async () => {
    const { result, made, create } = open(async () => made());
    const phase = () => result.current.status.phase;
    await waitFor(() => expect(phase()).toBe("ready"));
    act(() => result.current.change({ quality: "high" }));
    await waitFor(() => expect(lost).toHaveLength(2));
    await waitFor(() => expect(phase()).toBe("ready"));
    act(() => lost[1]());
    expect(result.current.status).toMatchObject(heavy);
    expect(saved()).toMatchObject({ quality: "auto" });
    expect(create).toHaveBeenCalledTimes(2);
  });
});

describe("WebGPU opt-in", () => {
  afterEach(() => vi.useRealTimers());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.mocked(useWebGPUTrial).mockReturnValue(false);
    vi.mocked(offersWebGPU).mockReturnValue(false);
    preview.mockReset();
    vi.mocked(sendEvent).mockClear();
    vi.mocked(BroadcastScene.create).mockReset();
  });

  it.each([
    "default",
    "touch",
    "http",
    "seat",
    "eyes",
    "reject",
    "loss",
    "timeout",
    "init loss",
    "resize",
  ])("uses a safe GL surface after %s", async (reason) => {
    vi.mocked(offersWebGPU).mockReturnValue(reason !== "http");
    vi.mocked(useWebGPUTrial).mockReturnValue(reason !== "touch" && reason !== "default");
    vi.mocked(sendEvent).mockClear();
    vi.spyOn(window, "matchMedia").mockReturnValue(
      Object.assign(new EventTarget(), { matches: reason === "touch" }) as MediaQueryList,
    );
    const host = document.body.appendChild(document.createElement("canvas"));
    let recover: (error: unknown, reason: "device_lost") => void = vi.fn();
    let live: () => void = vi.fn();
    const lose = () => recover(new Error("driver message"), "device_lost");
    const pending = Promise.withResolvers<void>();
    const release = vi.fn();
    let gpu: HTMLCanvasElement | undefined;
    preview.mockImplementation(async ({ canvas }, lost, verified) => {
      live = verified;
      gpu = canvas;
      recover = lost;
      if (reason === "reject") throw new Error("init");
      if (reason === "timeout" || reason === "init loss") await pending.promise;
      return { dispose: release };
    });
    const dispose = vi.fn();
    const resolution = vi.fn<Scene["setResolution"]>();
    if (reason === "resize")
      resolution.mockImplementationOnce(() => {
        throw new Error("resize failed");
      });
    const create = vi
      .mocked(BroadcastScene.create)
      .mockReset()
      .mockImplementation(
        async () =>
          ({ dispose, setResolution: resolution, setReducedMotion: vi.fn() }) as unknown as Scene,
      );
    if (reason === "timeout") vi.useFakeTimers();
    const { result, unmount } = renderHook(useBroadcastScene, {
      initialProps: {
        canvas: { current: host },
        settings: {
          quality: "high",
          watching: reason === "seat" || reason === "eyes" ? reason : "tv",
        },
        timeOfDay: "day",
        looks: teamLooks(makeState()),
        identity: "park",
        state: () => makeState(),
      } as unknown as Parameters<typeof useBroadcastScene>[0],
    });
    if (reason === "timeout") {
      await act(async () => {
        await vi.dynamicImportSettled();
        await vi.advanceTimersByTimeAsync(61_000);
      });
      vi.useRealTimers();
    }
    if (reason === "init loss") {
      await waitFor(() => expect(preview).toHaveBeenCalledOnce());
      act(() => lose());
    }
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    if (reason === "timeout" || reason === "init loss") {
      await act(async () => pending.resolve());
      expect(release).toHaveBeenCalledOnce();
      expect(create).toHaveBeenCalledOnce();
    }
    if (reason === "loss") {
      expect(sendEvent).not.toHaveBeenCalledWith("broadcast_renderer", {
        action: "ready",
        renderer: "webgpu",
      });
      expect(result.current).toMatchObject({ live: false });
      act(() => live());
      expect(result.current).toMatchObject({ live: true });
      act(() => {
        expect(sendEvent).toHaveBeenCalledWith("broadcast_renderer", {
          action: "ready",
          renderer: "webgpu",
        });
        lose();
        lose();
      });
      await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
      expect(dispose).toHaveBeenCalledOnce();
    }
    expect(preview).toHaveBeenCalledTimes(
      ["loss", "reject", "timeout", "init loss", "resize"].includes(reason) ? 1 : 0,
    );
    const fallbacks = vi
      .mocked(sendEvent)
      .mock.calls.filter(
        ([name, params]) => name === "broadcast_renderer" && params?.action === "fallback",
      );
    const expected =
      reason === "resize"
        ? "frame"
        : reason === "reject"
          ? "startup"
          : reason === "timeout"
            ? "timeout"
            : reason.includes("loss")
              ? "device_lost"
              : null;
    expect(fallbacks).toEqual(
      expected
        ? [["broadcast_renderer", { action: "fallback", renderer: "webgpu", reason: expected }]]
        : [],
    );
    const webgl = { action: "ready", renderer: "webgl" };
    if (reason === "seat" || reason === "eyes") {
      expect(sendEvent).not.toHaveBeenCalledWith("broadcast_renderer", webgl);
    } else {
      expect(sendEvent).toHaveBeenCalledWith("broadcast_renderer", webgl);
    }
    const last = create.mock.calls.at(-1)!;
    expect(last[0].canvas).not.toBe(gpu);
    expect(last[2]).toBeUndefined();
    unmount();
    expect(host.isConnected).toBe(true);
    host.remove();
  });
});
