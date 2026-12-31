import {
  DEFAULT_BROADCAST_SETTINGS as defaults,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import * as announceModule from "@feat/gameplay/utils/announce";
import { act, renderHook } from "@testing-library/react";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useVolumeControls } from "./useVolumeControls";

vi.mock(import("@blipit/broadcast/components/settings"), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useBroadcastSettings: vi.fn<typeof actual.useBroadcastSettings>(() => [
      { ...actual.DEFAULT_BROADCAST_SETTINGS, independentMusic: true },
      vi.fn(),
    ]),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("useVolumeControls", () => {
  it.each([0, 0.7])(
    "adjusts only the stadium channel in a game with its saved level at %s",
    (level) => {
      const update = vi.fn();
      const settings = {
        ...defaults,
        independentMusic: true as const,
        volumes: { ...defaults.volumes, music: level },
        muted: { ...defaults.muted, music: true },
        soundOff: true,
      };
      vi.mocked(useBroadcastSettings).mockReturnValue([settings, update]);
      const apply = vi.spyOn(announceModule, "setMusicVolume").mockImplementation(() => {});
      localStorage.setItem("musicVolume", "0.25");
      const { result } = renderHook(() => useVolumeControls(1, true));
      expect(result.current.musicVolume).toBe(0);
      act(() => result.current.handleToggleMusicMute());
      expect(update).toHaveBeenCalledWith(
        level ? { muted: defaults.muted } : { volumes: defaults.volumes, muted: defaults.muted },
      );
      const change = { target: { value: "0.35" } } as React.ChangeEvent<HTMLInputElement>;
      act(() => result.current.handleMusicVolumeChange(change));
      expect(update).toHaveBeenLastCalledWith({
        volumes: { ...defaults.volumes, music: 0.35 },
        muted: defaults.muted,
      });
      expect(result.current.menuMusic.volume).toBe(0.25);
      expect(apply).toHaveBeenLastCalledWith(0);
    },
  );
  it("returns default volumes of 1 when localStorage is empty", () => {
    const { result } = renderHook(() => useVolumeControls());
    expect(result.current.announcementVolume).toBe(1);
    expect(result.current.alertVolume).toBe(1);
  });

  it("applies the main Sound level without overwriting the music fader", () => {
    localStorage.setItem("musicVolume", "0.6");
    const apply = vi.spyOn(announceModule, "setMusicVolume").mockImplementation(() => {});
    const { result, rerender } = renderHook((sound: number) => useVolumeControls(sound), {
      initialProps: 0.5,
    });
    expect(apply).toHaveBeenLastCalledWith(0.3);
    rerender(0);
    expect(apply).toHaveBeenLastCalledWith(0);
    expect(result.current.musicVolume).toBe(0.6);
    rerender(1);
    expect(apply).toHaveBeenLastCalledWith(0.6);
    expect(localStorage.getItem("musicVolume")).toBe("0.6");
  });

  it("syncs announcementVolume to audio module on mount", () => {
    const spy = vi.spyOn(announceModule, "setAnnouncementVolume").mockImplementation(() => {});
    renderHook(() => useVolumeControls());
    expect(spy).toHaveBeenCalledWith(1);
  });

  it("syncs alertVolume to audio module on mount", () => {
    const spy = vi.spyOn(announceModule, "setAlertVolume").mockImplementation(() => {});
    renderHook(() => useVolumeControls());
    expect(spy).toHaveBeenCalledWith(1);
  });

  it("handleAlertVolumeChange updates alertVolume", () => {
    const { result } = renderHook(() => useVolumeControls());
    act(() => {
      result.current.handleAlertVolumeChange({
        target: { value: "0.5" },
      } as React.ChangeEvent<HTMLInputElement>);
    });
    expect(result.current.alertVolume).toBe(0.5);
  });

  it("handleAnnouncementVolumeChange updates announcementVolume", () => {
    const { result } = renderHook(() => useVolumeControls());
    act(() => {
      result.current.handleAnnouncementVolumeChange({
        target: { value: "0.3" },
      } as React.ChangeEvent<HTMLInputElement>);
    });
    expect(result.current.announcementVolume).toBe(0.3);
  });

  it("handleToggleAlertMute mutes when volume > 0", () => {
    const { result } = renderHook(() => useVolumeControls());
    act(() => {
      result.current.handleToggleAlertMute();
    });
    expect(result.current.alertVolume).toBe(0);
  });

  it("handleToggleAlertMute restores volume when already muted", () => {
    const { result } = renderHook(() => useVolumeControls());
    // First mute
    act(() => {
      result.current.handleToggleAlertMute();
    });
    expect(result.current.alertVolume).toBe(0);
    // Then unmute — should restore to 1
    act(() => {
      result.current.handleToggleAlertMute();
    });
    expect(result.current.alertVolume).toBe(1);
  });

  it("handleToggleAnnouncementMute mutes when volume > 0", () => {
    const { result } = renderHook(() => useVolumeControls());
    act(() => {
      result.current.handleToggleAnnouncementMute();
    });
    expect(result.current.announcementVolume).toBe(0);
  });

  it("handleToggleAnnouncementMute restores volume when already muted", () => {
    const { result } = renderHook(() => useVolumeControls());
    act(() => {
      result.current.handleToggleAnnouncementMute();
    });
    act(() => {
      result.current.handleToggleAnnouncementMute();
    });
    expect(result.current.announcementVolume).toBe(1);
  });

  it("notices music muted in the help when the browser brings this page back", () => {
    const { result } = renderHook(() => useVolumeControls());
    localStorage.setItem("musicVolume", "0");
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });
    expect(result.current.musicVolume).toBe(0);
    expect(result.current.alertVolume).toBe(1);
  });
  it("inherits an existing mute once, then keeps an independent audible level per channel", () => {
    localStorage.setItem("alertVolume", "0");
    const first = renderHook(useVolumeControls);
    expect(first.result.current.musicVolume).toBe(0);
    const input = (n: string) => ({ target: { value: n } }) as React.ChangeEvent<HTMLInputElement>;
    act(() => first.result.current.handleAlertVolumeChange(input("0.2")));
    expect(first.result.current.musicVolume).toBe(0);
    act(() => first.result.current.handleMusicVolumeChange(input("0.45")));
    act(() => first.result.current.handleAnnouncementVolumeChange(input("0.8")));
    act(() => first.result.current.handleToggleMusicMute());
    expect(first.result.current.alertVolume).toBe(0.2);
    act(() => first.result.current.handleToggleAlertMute());
    act(() => first.result.current.handleToggleAnnouncementMute());
    first.unmount();
    const { result } = renderHook(useVolumeControls);
    expect(result.current.musicVolume).toBe(0);
    act(() => result.current.handleToggleMusicMute());
    expect(result.current.alertVolume).toBe(0);
    act(() => result.current.handleToggleAlertMute());
    act(() => result.current.handleToggleAnnouncementMute());
    expect(result.current).toMatchObject({
      musicVolume: 0.45,
      alertVolume: 0.2,
      announcementVolume: 0.8,
    });
  });
});
