import { expect, it, vi } from "vitest";

const volume = vi.hoisted(() => vi.fn());
vi.mock("@feat/gameplay/utils/themePlace", () => ({
  findThemePlace: () => ({ url: "/music.mp3" }),
}));
vi.mock("@feat/gameplay/utils/announce", () => ({
  setMusicVolume: volume,
  startHomeScreenMusic: (_url: string, audible: () => void) => audible(),
  stopHomeScreenMusic: vi.fn(),
}));

it("keeps Help mute, unmute and restored tabs on the music channel only", async () => {
  localStorage.setItem("musicVolume", "0.34");
  localStorage.setItem("alertVolume", "0.82");
  await import("../../../help-site/src/scripts/music");
  const button = document.querySelector<HTMLButtonElement>(".music-button")!;
  expect(button).toHaveAccessibleName("Mute music");
  expect(volume).toHaveBeenLastCalledWith(0.34);
  button.click();
  expect(localStorage.getItem("musicVolumeBeforeMute")).toBe("0.34");
  expect(localStorage.getItem("musicVolume")).toBe("0");
  expect(localStorage.getItem("alertVolume")).toBe("0.82");
  expect(button).toHaveAccessibleName("Unmute music");
  button.click();
  expect(volume).toHaveBeenLastCalledWith(0.34);
  expect(localStorage.getItem("musicVolume")).toBe("0.34");
  // A different tab mutes at a different level while this page is in the back/forward cache.
  localStorage.setItem("musicVolume", "0");
  localStorage.setItem("musicVolumeBeforeMute", "0.47");
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  expect(volume).toHaveBeenLastCalledWith(0);
  button.click();
  expect(volume).toHaveBeenLastCalledWith(0.47);
  expect(localStorage.getItem("musicVolume")).toBe("0.47");
  expect(localStorage.getItem("alertVolume")).toBe("0.82");
  button.remove();
  localStorage.clear();
});
