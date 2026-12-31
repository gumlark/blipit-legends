import { useBroadcastSettings } from "@blipit/broadcast/components/settings";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useVolumeControls } from "./useVolumeControls";

vi.mock(
  "@feat/gameplay/utils/announce",
  () =>
    ({
      setMusicVolume: vi.fn(),
      setAnnouncementVolume: vi.fn(),
      setAlertVolume: vi.fn(),
    }) satisfies Pick<
      typeof import("@feat/gameplay/utils/announce"),
      "setMusicVolume" | "setAnnouncementVolume" | "setAlertVolume"
    >,
);

afterEach(() => localStorage.clear());
const openGame = () =>
  renderHook(() => ({ volume: useVolumeControls(1, true), mix: useBroadcastSettings() }));

it.each([
  [0, 0, true],
  [1, 0, false],
  [0, 1, false],
  [1, 1, false],
] as const)("splits saved announcements %s and music %s only once", (speech, music, silent) => {
  localStorage.setItem("announcementVolume", String(speech));
  localStorage.setItem("musicVolume", String(music));
  localStorage.setItem(
    "broadcastSettings",
    JSON.stringify({ volumes: { crowd: 0.25, effects: 0.4 }, quality: "low" }),
  );
  const first = openGame();
  const [settings, update] = first.result.current.mix;
  expect(settings.muted).toMatchObject({ crowd: silent, effects: silent, music: music === 0 });
  expect(settings.volumes).toMatchObject({ crowd: 0.25, effects: 0.4 });
  act(() =>
    update({
      muted: { ...settings.muted, crowd: false },
      volumes: { ...settings.volumes, crowd: 0.5 },
    }),
  );
  if (!music) act(() => first.result.current.volume.handleToggleMusicMute());
  first.unmount();
  const [saved] = openGame().result.current.mix;
  expect(saved).toMatchObject({
    quality: "low",
    independentMusic: true,
    muted: { crowd: false, effects: silent, music: false },
    volumes: { crowd: 0.5, effects: 0.4 },
  });
});
it("leaves a fresh mix audible", () => {
  const [settings] = openGame().result.current.mix;
  expect(settings.muted).toMatchObject({ music: false, crowd: false, effects: false });
});
