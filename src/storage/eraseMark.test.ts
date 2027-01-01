import { afterEach, expect, it, vi } from "vitest";

import { isEraseUnfinished, markEraseFinished, markEraseStarted } from "./eraseMark";
import { preferences, selectProfile } from "./progressProfile";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

/** Local storage with room for `size` characters more than it holds now. */
const leaveRoomFor = (size: number) => {
  const used = () =>
    Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).reduce(
      (sum, key) => sum + key.length + localStorage.getItem(key)!.length,
      0,
    );
  const limit = used() + size;
  const really = localStorage.setItem.bind(localStorage);
  vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
    if (used() + key.length + value.length > limit)
      throw new DOMException("full", "QuotaExceededError");
    really(key, value);
  });
};

it("remembers an erase from its start to its end, and keeps that out of backups", () => {
  expect(isEraseUnfinished()).toBe(false);
  markEraseStarted([]);
  expect(isEraseUnfinished()).toBe(true);
  expect(preferences()).toEqual({ local: {}, tab: {} });
  markEraseFinished();
  expect(isEraseUnfinished()).toBe(false);
});

it("takes the place of the longest thing to erase when there is no room", () => {
  localStorage.setItem("speed", "2");
  localStorage.setItem("teamDraft:new", "a team".repeat(20));
  leaveRoomFor(3);
  markEraseStarted(["speed", "teamDraft:new"]);
  expect(isEraseUnfinished()).toBe(true);
  expect(localStorage.getItem("speed")).toBe("2");
  expect(localStorage.getItem("teamDraft:new")).toBeNull();
});

it("changes nothing when there is no room even then", () => {
  localStorage.setItem("speed", "2");
  leaveRoomFor(0);
  expect(() => markEraseStarted(["speed"])).toThrow("full");
  expect(() => markEraseStarted([])).toThrow("full");
  expect(isEraseUnfinished()).toBe(false);
  expect(localStorage.getItem("speed")).toBe("2");
});

it("selects no other profile until erasing has finished", () => {
  const next = { name: "ballgameimport" + "a".repeat(32) };
  markEraseStarted([]);
  expect(() => selectProfile(next, { local: {}, tab: {} })).toThrow("finish that first");
  markEraseFinished();
  selectProfile(next, { local: {}, tab: {} });
});
