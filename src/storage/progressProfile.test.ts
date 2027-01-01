import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  databaseName,
  directory,
  preferences,
  selectProfile,
  undoInterruptedSwitch,
  validatePreferences,
  validName,
} from "./progressProfile";

const name = "ballgameimport" + "a".repeat(32);
const prefs = { local: { speed: "5" }, tab: { gameLeft: "{}" } };
describe("portable progress profiles", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  it("keeps counting choices and visit IDs on the receiving browser", () => {
    const local = {
      "blipit:countingOff": "1",
      "blipit:recordingAnswer": "no",
      "blipit:visitDates": "{}",
    };
    const tab = { "blipit:visit": "local-visit", "blipit:count": "off" };
    for (const [key, value] of Object.entries(local)) localStorage.setItem(key, value);
    for (const [key, value] of Object.entries(tab)) sessionStorage.setItem(key, value);
    expect(preferences()).toEqual({ local: {}, tab: {} });
    for (const key of Object.keys(local))
      expect(() => validatePreferences({ local: { [key]: "other" }, tab: {} })).toThrow();
    for (const key of Object.keys(tab))
      expect(() => validatePreferences({ local: {}, tab: { [key]: "other" } })).toThrow();
    selectProfile({ name }, prefs);
    for (const [key, value] of Object.entries(local)) expect(localStorage.getItem(key)).toBe(value);
    for (const [key, value] of Object.entries(tab)) expect(sessionStorage.getItem(key)).toBe(value);
  });

  it("restricts profile names and keeps unrelated values out of backup and restore", () => {
    expect(validName("ballgame")).toBe(true);
    for (const bad of ["", "different", "ballgameimport123", "ballgame--1--teams"])
      expect(validName(bad)).toBe(false);
    localStorage.setItem("other", "private");
    localStorage.setItem("speed", "1");
    localStorage.setItem("teamDraft:new", "{}");
    localStorage.setItem("decisionSeconds", "30");
    sessionStorage.setItem("teamDraft:4", "{}");
    expect(preferences()).toEqual({
      local: { speed: "1", decisionSeconds: "30", "teamDraft:new": "{}" },
      tab: { "teamDraft:4": "{}" },
    });
    expect(() => validatePreferences({ local: { secret: "x" }, tab: {} })).toThrow();
    expect(() => selectProfile({ name: "wrong" }, prefs)).toThrow();
    selectProfile({ name }, prefs);
    expect(databaseName()).toBe(name);
    expect(localStorage.getItem("other")).toBe("private");
    expect(preferences()).toEqual(prefs);
    const old = directory().previous[0];
    selectProfile(old, old.prefs);
    expect(databaseName()).toBe("ballgame");
    expect(directory().previous[0].name).toBe(name);
    expect(sessionStorage.getItem("teamDraft:4")).toBe("{}");
  });
  it("rolls back a failed settings write without changing the selected database", () => {
    localStorage.setItem("speed", "1");
    const real = localStorage;
    vi.stubGlobal("localStorage", {
      get length() {
        return real.length;
      },
      key: (n: number) => real.key(n),
      getItem: (key: string) => real.getItem(key),
      removeItem: (key: string) => real.removeItem(key),
      setItem(key: string, value: string) {
        if (key === "speed" && value === "5") throw new DOMException("Full", "QuotaExceededError");
        real.setItem(key, value);
      },
    });
    try {
      expect(() => selectProfile({ name }, prefs)).toThrow(/Full/);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(databaseName()).toBe("ballgame");
    expect(localStorage.getItem("speed")).toBe("1");
    expect(directory().rollback).toBeUndefined();
  });
  it("keeps the old profile when a big unsaved team doesn't fit twice", () => {
    const team = "x".repeat(200_000);
    localStorage.setItem("teamDraft:new", team);
    const setItem = localStorage.setItem.bind(localStorage);
    const full = vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
      if (value.length > team.length) throw new DOMException("Full", "QuotaExceededError");
      setItem(key, value);
    });
    try {
      expect(() => selectProfile({ name }, prefs)).toThrow(/Full/);
    } finally {
      full.mockRestore();
    }
    expect(databaseName()).toBe("ballgame");
    expect(directory().rollback).toBeUndefined();
    expect(localStorage.getItem("teamDraft:new")).toBe(team);
  });
  it("replays an interrupted switch on startup", () => {
    localStorage.setItem(
      "blipit:legends:profiles",
      JSON.stringify({ active: { name: "ballgame" }, previous: [], rollback: prefs }),
    );
    localStorage.setItem("speed", "2");
    undoInterruptedSwitch();
    expect(preferences()).toEqual(prefs);
    expect(directory().rollback).toBeUndefined();
  });
});
