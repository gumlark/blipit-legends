import { generateDefaultCustomTeamDraft } from "@feat/customTeams/generation/generateDefaultTeam";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { editorReducer, initEditorState } from "./editorState";
import { forgetDraft, hasOutdatedDraft, keepDraft, type KeptDraft, readDraft } from "./keptDraft";

const NEW = "teamDraft:new";
const draftOf = (teamId: string, name: string, savedAt?: string): KeptDraft => ({
  teamId,
  savedAt,
  part: "players",
  state: { ...initEditorState(undefined), name },
});
const leaveApp = () => window.dispatchEvent(new Event("pagehide"));
const nameOf = (editedId?: string, savedAt?: string) => readDraft(editedId, savedAt)?.state.name;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  leaveApp();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("keeps a draft when the app is closed, which only leaves the device's storage", () => {
  keepDraft(undefined, draftOf("t1", "Herons"));
  leaveApp();
  sessionStorage.clear();
  expect(nameOf()).toBe("Herons");
  expect(readDraft(undefined, undefined)?.part).toBe("players");
});

it("writes a row of quick changes once, and shows the newest meanwhile", () => {
  const write = vi.spyOn(localStorage, "setItem");
  for (const name of ["H", "He", "Her"]) keepDraft(undefined, draftOf("t1", name));
  expect(write).not.toHaveBeenCalled();
  expect(nameOf()).toBe("Her");
  vi.advanceTimersByTime(500);
  expect(write).toHaveBeenCalledTimes(1);
  expect(nameOf()).toBe("Her");
});

it("doesn't write a draft that was thrown away a moment before", () => {
  keepDraft(undefined, draftOf("t1", "Herons"));
  forgetDraft(undefined, "t1");
  vi.advanceTimersByTime(500);
  expect(localStorage.getItem(NEW)).toBeNull();
  expect(nameOf()).toBeUndefined();
});

it("falls back to the tab while the device is full", () => {
  keepDraft(undefined, draftOf("t1", "Old"));
  leaveApp();
  vi.spyOn(localStorage, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  keepDraft(undefined, draftOf("t1", "Newer"));
  leaveApp();
  expect(sessionStorage.getItem(NEW)).toContain("Newer");
  expect(nameOf()).toBe("Newer");
  forgetDraft(undefined, "t1");
  expect(nameOf()).toBeUndefined();
});

it("stays small however many random rosters were tried", () => {
  const one = editorReducer(initEditorState(undefined), {
    type: "APPLY_DRAFT",
    draft: generateDefaultCustomTeamDraft("herons"),
  });
  const { lineup, bench, pitchers } = one;
  const state = { ...one, replacedRosters: Array(20).fill({ lineup, bench, pitchers }) };
  keepDraft(undefined, { teamId: "t1", state });
  leaveApp();
  expect(localStorage.getItem(NEW)!.length).toBeLessThan(50_000);
  expect(readDraft(undefined, undefined)?.state.replacedRosters).toHaveLength(2);
});

it("leaves another tab's draft on the device alone", () => {
  keepDraft(undefined, draftOf("t1", "First"));
  leaveApp();
  const second = { onDevice: false };
  expect(readDraft(undefined, undefined, second)).toBeNull();
  keepDraft(undefined, draftOf("t2", "Second"), second);
  leaveApp();
  expect(localStorage.getItem(NEW)).toContain("First");
  // The first tab is closed by now, so the second one could have the place.
  keepDraft(undefined, draftOf("t2", "Second"));
  leaveApp();
  expect(localStorage.getItem(NEW)).toContain("First");
  forgetDraft(undefined, "t2");
  expect(nameOf()).toBe("First");
});

it("tells when the team was saved again since", () => {
  keepDraft("t3", draftOf("t3", "Otters", "monday"));
  leaveApp();
  expect(nameOf("t3", "monday")).toBe("Otters");
  expect(hasOutdatedDraft("t3", "monday")).toBe(false);
  expect(nameOf("t3", "tuesday")).toBeUndefined();
  expect(hasOutdatedDraft("t3", "tuesday")).toBe(true);
  forgetDraft("t3");
  expect(hasOutdatedDraft("t3", "tuesday")).toBe(false);
});

it("still opens a draft from the tab storage of earlier versions, but none it can't read", () => {
  const { state } = draftOf("t1", "Earlier");
  sessionStorage.setItem(NEW, JSON.stringify({ teamId: "t1", state }));
  expect(nameOf()).toBe("Earlier");
  for (const text of ["{", "{}", JSON.stringify({ version: 99, teamId: "t1", state })]) {
    sessionStorage.setItem(NEW, text);
    expect(nameOf()).toBeUndefined();
  }
});
