import { afterEach, describe, expect, it, vi } from "vitest";

import { getInitialMusicVolume, getMusicVolumeBeforeMute, readSoundLevel } from "./musicVolume";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});
describe("music settings", () => {
  it.each([
    ['{"soundOff":true,"sound":0.6}', 0],
    ['{"sound":0}', 0],
    ['{"sound":0.6}', 0.6],
    ['{"sound":2}', 1],
    ["invalid", 1],
  ] as const)("reads global Sound on Help from %s", (raw, expected) => {
    localStorage.setItem("broadcastSettings", raw);
    expect(readSoundLevel()).toBe(expected);
  });
  it.each([0, 0.45, 1])("migrates an old alert level of %s only once", (level) => {
    localStorage.setItem("alertVolume", String(level));
    expect(getInitialMusicVolume()).toBe(level);
    expect(localStorage.getItem("musicVolume")).toBe(String(level));
    localStorage.setItem("alertVolume", "0.2");
    expect(getInitialMusicVolume()).toBe(level);
    expect(localStorage.getItem("alertVolume")).toBe("0.2");
  });
  it.each(["false", "null", '"0.2"', "-0.2", "1.2", "invalid"])(
    "ignores invalid legacy level %s",
    (raw) => {
      localStorage.setItem("alertVolume", raw);
      expect(getInitialMusicVolume()).toBe(1);
      expect(localStorage.getItem("alertVolume")).toBe(raw);
    },
  );
  it("keeps the chosen mute, limits and last audible music level separate from alerts", () => {
    localStorage.setItem("alertVolume", "0.8");
    localStorage.setItem("musicVolume", "0");
    localStorage.setItem("musicVolumeBeforeMute", "0.3");
    expect(getInitialMusicVolume()).toBe(0);
    expect(getMusicVolumeBeforeMute()).toBe(0.3);
    localStorage.setItem("musicVolume", "-1");
    expect(getInitialMusicVolume()).toBe(0);
    localStorage.setItem("musicVolume", "1.1");
    expect(getInitialMusicVolume()).toBe(1);
    localStorage.setItem("musicVolumeBeforeMute", "0");
    expect(getMusicVolumeBeforeMute()).toBe(1);
  });
  it("keeps a readable old setting even when storage does not permit writes", () => {
    localStorage.setItem("alertVolume", "0.27");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(getInitialMusicVolume()).toBe(0.27);
  });
  it("defaults safely when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(getInitialMusicVolume()).toBe(1);
    expect(getMusicVolumeBeforeMute()).toBe(1);
  });
});
