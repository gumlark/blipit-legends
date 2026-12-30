import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sendEvent = vi.hoisted(() => vi.fn());
vi.mock("./analytics", () => ({ sendEvent }));

let leaving: typeof import("./reportLeaving");
let moments: typeof import("./gameMoment");
let listeners: AbortController;

const show = (hidden: boolean) => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(hidden);
  document.dispatchEvent(new Event("visibilitychange"));
};
const close = () => window.dispatchEvent(new Event("pagehide"));
const reports = () => sendEvent.mock.calls.map(([, details]) => details);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["performance"], now: 0 });
  vi.resetModules();
  sendEvent.mockClear();
  // Every test gets a page of its own, so the last one's listeners have to go.
  listeners = new AbortController();
  for (const target of [document, window] as EventTarget[]) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, "addEventListener").mockImplementation((type, listener) =>
      add(type, listener, { signal: listeners.signal }),
    );
  }
  leaving = await import("./reportLeaving");
  moments = await import("./gameMoment");
});
afterEach(() => {
  listeners.abort();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("reports a visit without any game", () => {
  leaving.reportLeaving();
  vi.advanceTimersByTime(4000);
  show(true);
  expect(sendEvent.mock.calls).toEqual([
    ["page_left", { seconds: 4, doing: "none", picture: "none", closing: false }],
  ]);
});

it("says what was going on in the game and with the 3D picture", () => {
  leaving.reportLeaving();
  moments.setGameMoment("play");
  leaving.setPicture("loading");
  close();
  expect(reports()).toEqual([{ seconds: 0, doing: "play", picture: "loading", closing: true }]);
});

it("reports a page that closes once, whichever the browser says first", () => {
  leaving.reportLeaving();
  close();
  show(true);
  expect(reports()).toHaveLength(1);
  show(false);
  show(true);
  close();
  expect(reports()).toHaveLength(2);
});

it("adds up only the time the page could be seen", () => {
  leaving.reportLeaving();
  vi.advanceTimersByTime(10_000);
  show(true);
  vi.advanceTimersByTime(60_000);
  show(false);
  vi.advanceTimersByTime(5000);
  show(true);
  expect(reports().map(({ seconds }) => seconds)).toEqual([10, 15]);
});

it("goes on after a page came back from the browser's memory", () => {
  leaving.reportLeaving();
  close();
  window.dispatchEvent(new Event("pageshow"));
  vi.advanceTimersByTime(3000);
  close();
  expect(reports().map(({ seconds }) => seconds)).toEqual([0, 3]);
});

it("listens once, and says nothing about a page that was never shown", () => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  leaving.reportLeaving();
  leaving.reportLeaving();
  close();
  expect(reports()).toEqual([]);
  show(false);
  show(true);
  expect(reports()).toHaveLength(1);
});
