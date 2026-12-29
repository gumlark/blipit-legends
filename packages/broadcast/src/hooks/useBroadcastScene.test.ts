import type { TimeOfDay } from "@blipit/scene3d/renderer/types";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { BROADCAST_SETTINGS_KEY, useBroadcastSettings } from "../components/settings";
import { BroadcastScene } from "../renderer/scene/BroadcastScene";
import { teamLooks } from "../renderer/scene/teamLooks";
import { useBroadcastScene } from "./useBroadcastScene";

vi.mock("@feat/gameplay/context/gamePlace", () => ({ useGamePlace: () => ({ attendance }) }));
const attendance = { seed: 4, share: 0.75 };
vi.mock("../offline/fetchCode", () => ({ fetchCode: async () => {} }));

it("builds the park for the time of day the game is played at, not the one in the settings", async () => {
  const setResolution = vi.fn();
  const display = new EventTarget() as MediaQueryList;
  const media = vi.spyOn(window, "matchMedia").mockReturnValue(display);
  const create = vi.spyOn(BroadcastScene, "create").mockImplementation(
    async () =>
      ({
        dispose: vi.fn(),
        setResolution,
        setReducedMotion: vi.fn(),
      }) as unknown as BroadcastScene,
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
  // All of the 3D code is imported for real, which a busy machine takes a while over.
  await waitFor(() => expect(result.current.phase).toBe("ready"), { timeout: 20_000 });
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
  await waitFor(() => expect(built()).toEqual(["night", "sunset"]), { timeout: 20_000 });
  unmount();
  setResolution.mockClear();
  display.dispatchEvent(new Event("change"));
  expect(setResolution).not.toHaveBeenCalled();
  media.mockRestore();
}, 300_000);

describe("a phone that can't carry the picture that was chosen", () => {
  const lost: (() => void)[] = [];
  const open = (createNext: () => Promise<BroadcastScene>, touch = true) => {
    const phone = Object.assign(new EventTarget(), { matches: touch }) as unknown as MediaQueryList;
    vi.spyOn(window, "matchMedia").mockReturnValue(phone);
    const made = () =>
      ({ dispose, setResolution: vi.fn(), setReducedMotion: vi.fn() }) as unknown as BroadcastScene;
    const dispose = vi.fn();
    const create = vi.spyOn(BroadcastScene, "create").mockImplementation(async (options) => {
      lost.push(options.onContextLost);
      options.onProgress?.(0.65, false);
      return create.mock.calls.length === 1 ? made() : createNext();
    });
    const canvas = { current: document.body.appendChild(document.createElement("canvas")) };
    const looks = teamLooks(makeState());
    const rest = { canvas, looks, identity: "park", timeOfDay: "day", state: () => makeState() };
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
    localStorage.clear();
    lost.length = 0;
  });

  it("gives up on one that never comes, and has a lighter one ready", async () => {
    let arrive = (_: BroadcastScene) => {};
    const { result, made, dispose, create } = open(
      () => new Promise((resolve) => (arrive = resolve)),
    );
    const phase = () => result.current.status.phase;
    await waitFor(() => expect(phase()).toBe("ready"), { timeout: 20_000 });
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
  }, 60_000);

  it("gives up on the first one too, once nothing is left to download", async () => {
    const { result, create } = open(async () => ({}) as BroadcastScene);
    let progress = (_: number, _downloading: boolean) => {};
    create.mockImplementation((options) => {
      progress = options.onProgress!;
      return new Promise(() => {});
    });
    await waitFor(() => expect(create).toHaveBeenCalled(), { timeout: 20_000 });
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
  }, 60_000);

  it("lets a computer take its time", async () => {
    const { result, create } = open(async () => ({}) as BroadcastScene, false);
    create.mockImplementation((options) => {
      options.onProgress!(0.8, false);
      return new Promise(() => {});
    });
    await waitFor(() => expect(create).toHaveBeenCalled(), { timeout: 20_000 });
    vi.useFakeTimers();
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await act(() => vi.advanceTimersByTimeAsync(600_000));
    expect(result.current.status.phase).toBe("loading");
  }, 60_000);

  it("has a lighter one ready when the phone takes its graphics away", async () => {
    const { result, made, create } = open(async () => made());
    const phase = () => result.current.status.phase;
    await waitFor(() => expect(phase()).toBe("ready"), { timeout: 20_000 });
    act(() => result.current.change({ quality: "high" }));
    await waitFor(() => expect(lost).toHaveLength(2));
    await waitFor(() => expect(phase()).toBe("ready"));
    act(() => lost[1]());
    expect(result.current.status).toMatchObject(heavy);
    expect(saved()).toMatchObject({ quality: "auto" });
    expect(create).toHaveBeenCalledTimes(2);
  }, 60_000);
});
