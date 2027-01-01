import { createStadiumAudio } from "@blipit/broadcast/audio";
import { effectiveVolume, useBroadcastSettings } from "@blipit/broadcast/components/settings";
import { act, fireEvent, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useBullpenSound } from "./useBullpenSound";

vi.mock("@blipit/broadcast/audio", () => ({
  createStadiumAudio: vi.fn(() => ({
    unlock: vi.fn(),
    setPaused: vi.fn(),
    setVolume: vi.fn(),
    setExcitement: vi.fn(),
    dispose: vi.fn(),
  })),
}));
it("unlocks on input, pauses in the background and removes all listeners on exit", () => {
  const { result, unmount } = renderHook(() => useBullpenSound("practice"));
  const park = result.current.current!;
  expect(createStadiumAudio).toHaveBeenCalledWith({ identity: "practice" });
  expect(park.unlock).toHaveBeenCalledOnce();
  fireEvent.keyDown(window);
  fireEvent.pointerDown(window);
  expect(park.unlock).toHaveBeenCalledTimes(3);
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  try {
    fireEvent(document, new Event("visibilitychange"));
    expect(park.setPaused).toHaveBeenLastCalledWith(true);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    expect(park.setPaused).toHaveBeenLastCalledWith(false);
    unmount();
    expect(park.dispose).toHaveBeenCalledOnce();
    expect(result.current.current).toBeNull();
    fireEvent.keyDown(window);
    fireEvent.pointerDown(window);
    fireEvent(document, new Event("visibilitychange"));
    expect(park.unlock).toHaveBeenCalledTimes(3);
    expect(park.setPaused).toHaveBeenCalledTimes(2);
  } finally {
    hidden.mockRestore();
  }
});
it("uses stadium effects, quiet crowd and live mute settings across matchups", () => {
  const { result, rerender } = renderHook(
    (id: string) => ({ audio: useBullpenSound(id), prefs: useBroadcastSettings() }),
    { initialProps: "one" },
  );
  const park = result.current.audio.current!;
  const [settings, update] = result.current.prefs;
  expect(park.setVolume).toHaveBeenCalledWith("effects", effectiveVolume(settings, "effects"));
  expect(park.setVolume).toHaveBeenCalledWith("crowd", effectiveVolume(settings, "crowd") * 0.22);
  for (const channel of ["music", "booth", "pa"])
    expect(park.setVolume).toHaveBeenCalledWith(channel, 0);
  act(() => update({ soundOff: true }));
  expect(park.setVolume).toHaveBeenCalledWith("effects", 0);
  expect(park.setVolume).toHaveBeenCalledWith("crowd", 0);
  rerender("two");
  expect(park.dispose).toHaveBeenCalledOnce();
  expect(result.current.audio.current!.setVolume).toHaveBeenCalledWith("effects", 0);
  act(() => update({ soundOff: settings.soundOff }));
});
