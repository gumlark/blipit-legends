import type { Cue } from "@blipit/scene3d/timeline/types";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeState } from "@test/helpers/gameplay";

import type { BoothLine, BoothRequest } from "../booth/types";
import { type BroadcastSettings, DEFAULT_BROADCAST_SETTINGS } from "../components/settings";
import type { PlayScript } from "../timeline/playScript";
import { useClassicRadio } from "./useClassicRadio";

const live = makeState({ teams: ["Away", "Home"] });
let saved: BroadcastSettings;
const suppress = vi.fn();
const mix = {
  onMusic: () => () => {},
  setVolume: vi.fn(),
  setPaused: vi.fn(),
  setOnAir: vi.fn(),
  unlock: vi.fn(),
  prepareSounds: vi.fn(),
  playSound: vi.fn(),
  playCrowd: vi.fn(),
  flush: vi.fn(),
  dispose: vi.fn(),
};
const voice = {
  kind: "device",
  whenReady: vi.fn(async () => {}),
  prepare: vi.fn(async () => {}),
  speak: vi.fn(
    (_line: BoothLine, signal: AbortSignal) =>
      new Promise<boolean>((resolve) => {
        signal.addEventListener("abort", () => resolve(false), { once: true });
      }),
  ),
  setPaused: vi.fn(),
  setVolume: vi.fn(),
  dispose: vi.fn(),
};
const reset = vi.fn();
const write = vi.fn(({ style }: BoothRequest): BoothLine[] => [
  { speaker: "play_by_play", text: `Called on ${style}.`, energy: "excited", priority: 10 },
]);
vi.mock("@feat/gameplay/context/index", () => ({ useAuthoritativeGameContext: () => live }));
vi.mock("@feat/gameplay/utils/announce", () => ({
  setAnnouncementsSuppressed: (value: boolean) => suppress(value),
  setChimeShare: vi.fn(),
}));
vi.mock("../components/settings", async (original) => ({
  ...(await original<object>()),
  useBroadcastSettings: () => [saved],
}));
vi.mock("../audio/index", () => ({ createStadiumAudio: () => mix }));
vi.mock("../voices/studioVoices", () => ({
  studioVoicePack: () => ({
    getState: () => ({ status: "absent" }),
    subscribe: () => () => {},
  }),
  checkStudioVoices: async () => {},
}));
// Exercise the real cue filters, conductor, caption state and switching engine without audio hardware.
vi.mock("../booth/index", async () => ({
  createBoothConductor: (await import("../booth/conductor")).createBoothConductor,
  createVoiceEngine: () => voice,
  createCommentaryWriter: () => ({ write, reset }),
  gameRecordings: () => ({}),
}));

const initial = { paused: false, announcementVolume: 1, musicVolume: 1 };
const resultCue = { t: 2.1, kind: "booth", beat: "result" } as const;
const early = { ...resultCue, t: 1 };
const script = {
  event: { kind: "session", before: live, after: live, seq: 7 },
  cues: [early, resultCue],
  revealAt: 2,
  significance: 0,
  duration: 6,
} as unknown as PlayScript;
const mount = (props = initial) => renderHook(useClassicRadio, { initialProps: props });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  saved = DEFAULT_BROADCAST_SETTINGS;
});
afterEach(() => vi.useRealTimers());

describe("Classic on the Radio feed", () => {
  it("uses BlipIt Broadcast with a legacy field preference without rewriting TV or raising a silent channel", () => {
    saved = {
      ...saved,
      watching: "tv",
      commentary: "radio",
      announcers: { radio: "television" },
      volumes: { ...saved.volumes, booth: 0 },
      muted: { ...saved.muted, effects: true },
    };
    const { result } = mount();
    act(() => result.current.listener.onScript!(script));
    expect(write.mock.calls[0][0].style).toBe("radio");
    expect(voice.setVolume).toHaveBeenLastCalledWith(0);
    expect(mix.setVolume).toHaveBeenCalledWith("effects", 0);
    expect(saved).toMatchObject({ watching: "tv", commentary: "radio", volumes: { booth: 0 } });
  });

  it("plans once, holds speech and captions until the ruling, then clears both on a cut", async () => {
    const { result, unmount } = mount();
    const { listener, whenReady } = result.current;
    await whenReady();
    expect(voice.whenReady).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledWith(live);
    expect(suppress).toHaveBeenLastCalledWith(true);
    act(() => listener.onScript!(script));
    expect(write).toHaveBeenCalledOnce();
    expect(write.mock.calls[0][0].style).toBe("radio");
    const cue = async (c: Cue) =>
      act(async () => {
        listener.onCue!(c, script, 0);
        await vi.advanceTimersByTimeAsync(25);
      });
    await cue(early);
    expect(result.current.caption).toBeNull();
    expect(voice.speak).not.toHaveBeenCalled();
    await cue(resultCue);
    await cue(resultCue);
    expect(voice.speak).toHaveBeenCalledOnce();
    expect(result.current.caption).toBe("Walt: Called on radio.");
    act(() => listener.onFlush!());
    expect(result.current.caption).toBeNull();
    expect(voice.speak.mock.calls[0][1].aborted).toBe(true);
    expect(mix.flush).toHaveBeenCalledOnce();
    unmount();
    expect(suppress).toHaveBeenLastCalledWith(false);
    expect(voice.dispose).toHaveBeenCalledOnce();
  });

  it("keeps captions independent of a muted booth and never waits for muted speech", async () => {
    const { result, rerender } = mount({ ...initial, announcementVolume: 0, musicVolume: 0 });
    await result.current.whenReady();
    expect(voice.whenReady).not.toHaveBeenCalled();
    expect(voice.setVolume).toHaveBeenLastCalledWith(0);
    for (const channel of ["booth", "pa", "effects", "music", "crowd"])
      expect(mix.setVolume).toHaveBeenCalledWith(channel, 0);
    const { listener } = result.current;
    await act(async () => {
      listener.onScript!(script);
      listener.onCue!(resultCue, script, 0);
      await vi.advanceTimersByTimeAsync(25);
    });
    expect(result.current.caption).toBe("Walt: Called on radio.");
    saved = { ...saved, captions: false };
    rerender(initial);
    expect(result.current.caption).toBeNull();
    expect(result.current.listener).toBe(listener);
    expect(voice.setVolume).toHaveBeenLastCalledWith(1);
    saved = { ...saved, captions: true, pacing: "instant" };
    rerender(initial);
    expect(result.current.caption).toBeNull();
  });

  it("keeps the five channel levels, respects Radio off and pauses the same mix", () => {
    saved = {
      ...saved,
      watching: "tv",
      announcers: { radio: "off" },
      volumes: { booth: 0.6, music: 0.8, crowd: 0.3, effects: 0.7, pa: 0.4 },
      muted: { ...saved.muted, effects: true },
    };
    const props = { ...initial, announcementVolume: 0.5, musicVolume: 0.25 };
    const { result, rerender } = mount(props);
    expect(voice.setVolume).toHaveBeenLastCalledWith(0);
    expect(mix.setVolume).toHaveBeenCalledWith("music", 0.2);
    expect(mix.setVolume).toHaveBeenCalledWith("pa", 0.2);
    expect(mix.setVolume).toHaveBeenCalledWith("effects", 0);
    expect(mix.setVolume).toHaveBeenCalledWith("crowd", 0.3);
    expect(saved.watching).toBe("tv");
    expect(saved.volumes.booth).toBe(0.6);
    const { listener } = result.current;
    saved = { ...saved, watching: "radio" };
    rerender({ ...props, paused: true });
    expect(voice.setVolume).toHaveBeenLastCalledWith(0.3);
    expect(mix.setPaused).toHaveBeenLastCalledWith(true, false);
    expect(voice.setPaused).toHaveBeenLastCalledWith(true);
    expect(result.current.listener).toBe(listener);
    saved = { ...saved, muted: { ...saved.muted, booth: true } };
    rerender(props);
    expect(voice.setVolume).toHaveBeenLastCalledWith(0);
    expect(reset).toHaveBeenCalledOnce();
  });

  it("keeps independent saved mutes and zero levels on returning from audio-only Radio", () => {
    saved = {
      ...saved,
      watching: "radio",
      radioDisplay: "audio",
      muted: { ...saved.muted, booth: true },
      volumes: { ...saved.volumes, music: 0 },
    };
    mount({ ...initial, announcementVolume: 0.5 });
    expect(voice.setVolume).toHaveBeenLastCalledWith(0);
    expect(mix.setVolume).toHaveBeenCalledWith("music", 0);
    expect(mix.setVolume).toHaveBeenCalledWith("pa", 0.3);
    expect(mix.setVolume).toHaveBeenCalledWith("crowd", 0.7);
  });

  it("passes the Director's stadium cues and lateness to the Radio mixer", () => {
    const { result } = mount();
    const { onCue } = result.current.listener;
    const cheer = { t: 2, kind: "crowd", reaction: "cheer", intensity: 0.6, favors: 1 } as const;
    onCue!(cheer, script, 0.1);
    onCue!(cheer, script, 3);
    expect(mix.playCrowd).toHaveBeenCalledExactlyOnceWith("cheer", 0.6, 1);
  });
});
