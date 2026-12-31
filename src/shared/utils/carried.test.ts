import { readCarried, takeCarried } from "@blipit/analytics";
import { beforeEach, expect, it } from "vitest";

const DATES = "blipit:visitDates";
const old = { first: "2026-07-06", made: "2026-07-08", day: "2026-12-01" };
const here = { first: "2026-12-28", made: "2026-12-30", day: "2026-12-30" };
const kept = () => JSON.parse(localStorage.getItem(DATES) ?? "null");

beforeEach(() => localStorage.clear());

const ANSWER = "blipit:recordingAnswer";
const take = (carried: object) => takeCarried(window, JSON.stringify(carried));
const from = (dates: object) => ({ dates: JSON.stringify(dates) });

it("takes over the older history, and keeps the later day", () => {
  localStorage.setItem(DATES, JSON.stringify(here));
  take(from(old));
  expect(kept()).toEqual({ ...old, day: here.day });
  expect(JSON.parse(readCarried(window)!)).toEqual(from({ ...old, day: here.day }));
});

it("never replaces an older history with a newer one, or takes what isn't a note", () => {
  localStorage.setItem(DATES, JSON.stringify(old));
  take(from(here));
  take(from({ ...old, first: "2026-07-07" }));
  takeCarried(window, "not json");
  expect(kept()).toEqual(old);
});

it("carries Don't count me, which forgets what was noted here", () => {
  localStorage.setItem("blipit:countingOff", "1");
  localStorage.setItem(DATES, JSON.stringify(old));
  const sent = readCarried(window)!;
  expect(JSON.parse(sent)).toEqual({ off: true });
  localStorage.clear();
  localStorage.setItem(DATES, JSON.stringify(here));
  localStorage.setItem(ANSWER, JSON.stringify({ version: 2, answer: "yes", at: 1 }));
  takeCarried(window, sent);
  expect(localStorage.getItem("blipit:countingOff")).toBe("1");
  expect(localStorage.getItem(ANSWER)).toBeNull();
  expect(kept()).toBeNull();
  take(from(old));
  expect(kept()).toBeNull();
});

it("carries a No thanks, and never a yes", () => {
  localStorage.setItem(ANSWER, JSON.stringify({ version: 2, answer: "yes", at: 5 }));
  expect(readCarried(window)).toBe("{}");
  take({ no: 5 });
  expect(JSON.parse(localStorage.getItem(ANSWER)!)).toEqual({ version: 2, answer: "no", at: 5 });
  take({ no: 9 });
  expect(JSON.parse(localStorage.getItem(ANSWER)!).at).toBe(5);
});
