import { createIntroSound as play } from "@gumlark/blipit-components/game/StudioIntro/sound";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createIntroSound } from "./sound";
vi.mock("@gumlark/blipit-components/game/StudioIntro/sound", () => ({ createIntroSound: vi.fn() }));
describe("Legends intro music settings", () => {
  afterEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });
  it.each([
    ["0.3", 0.3],
    ["0", 0],
    ["nonsense", 1],
    ["2", 1],
  ])("migrates legacy alertVolume %s to the game's intro gain", (stored, gain) => {
    localStorage.setItem("alertVolume", stored);
    createIntroSound();
    expect(play).toHaveBeenCalledWith(expect.stringMatching(/big-chew\.mp3/), gain);
  });
  it("keeps the intro muted when manager alerts are audible", () => {
    localStorage.setItem("musicVolume", "0");
    localStorage.setItem("alertVolume", "1");
    createIntroSound();
    expect(play).toHaveBeenCalledWith(expect.any(String), 0);
  });
  it("falls back to the default when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    createIntroSound();
    expect(play).toHaveBeenCalledWith(expect.any(String), 1);
  });
});
