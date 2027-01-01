import { createStadiumAudio } from "@blipit/broadcast/audio";
import {
  DEFAULT_BROADCAST_SETTINGS,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import { fireEvent, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useBullpenSound } from "./useBullpenSound";

vi.mock("@blipit/broadcast/components/settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@blipit/broadcast/components/settings")>()),
  useBroadcastSettings: vi.fn<typeof useBroadcastSettings>(),
}));
const settings = {
  ...DEFAULT_BROADCAST_SETTINGS,
  sound: 0.5,
  volumes: { ...DEFAULT_BROADCAST_SETTINGS.volumes, crowd: 0.5, effects: 0.8 },
};
beforeEach(() => {
  vi.mocked(useBroadcastSettings).mockReturnValue([settings, vi.fn()]);
});

vi.mock("@blipit/broadcast/audio", async () => {
  const { practiceAudio } = await import("@test/helpers/pitchingPractice");
  return { createStadiumAudio: vi.fn<typeof createStadiumAudio>(practiceAudio) };
});
it("unlocks on input, pauses in the background and removes all listeners on exit", () => {
  const { result, unmount, rerender } = renderHook(
    (paused: boolean) => useBullpenSound("practice", paused),
    { initialProps: false },
  );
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
    rerender(true);
    expect(park.setPaused).toHaveBeenLastCalledWith(true);
    unmount();
    expect(park.dispose).toHaveBeenCalledOnce();
    expect(result.current.current).toBeNull();
    fireEvent.keyDown(window);
    fireEvent.pointerDown(window);
    fireEvent(document, new Event("visibilitychange"));
    expect(park.unlock).toHaveBeenCalledTimes(3);
    expect(park.setPaused).toHaveBeenCalledTimes(4);
  } finally {
    hidden.mockRestore();
  }
});
it("uses stadium effects, quiet crowd and live mute settings across matchups", () => {
  const { result, rerender } = renderHook((id: string) => useBullpenSound(id), {
    initialProps: "one",
  });
  const park = result.current.current!;
  expect(park.setVolume).toHaveBeenCalledWith("effects", 0.4);
  expect(park.setVolume).toHaveBeenCalledWith("crowd", 0.055);
  for (const channel of ["music", "booth", "pa"])
    expect(park.setVolume).toHaveBeenCalledWith(channel, 0);
  vi.mocked(useBroadcastSettings).mockReturnValue([{ ...settings, soundOff: true }, vi.fn()]);
  rerender("one");
  expect(park.setVolume).toHaveBeenCalledWith("effects", 0);
  expect(park.setVolume).toHaveBeenCalledWith("crowd", 0);
  rerender("two");
  expect(park.dispose).toHaveBeenCalledOnce();
  expect(result.current.current!.setVolume).toHaveBeenCalledWith("effects", 0);
});
