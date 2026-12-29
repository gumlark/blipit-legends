import { sendEvent } from "@shared/utils/analytics";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { autoQuality, PICTURE_LEVEL_KEY, PictureTrial } from "./pictureLevel";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

const DAY = 24 * 60 * 60 * 1000;
let hidden = false;

const device = ({ cores, touch = false, apple = false }: Record<string, unknown>) => {
  vi.stubGlobal("navigator", { ...navigator, hardwareConcurrency: cores });
  vi.stubGlobal("matchMedia", () => ({ matches: touch }));
  vi.stubGlobal("CSS", { supports: () => apple });
};
const IPHONE = { cores: 4, touch: true, apple: true };

const putAway = (away: boolean) => {
  hidden = away;
  document.dispatchEvent(new Event("visibilitychange"));
};

/** One visit to 3D on Automatic at this many frames a second. */
const watch = (fps: number, { minutes = 2, eased = false } = {}) => {
  const trial = new PictureTrial("auto");
  trial.ready();
  for (let i = 0; i < minutes * 60 * fps; i++) trial.sample(1 / fps, eased);
  return trial;
};

beforeEach(() => {
  localStorage.clear();
  vi.mocked(sendEvent).mockClear();
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
});
afterEach(() => {
  // Anything still listening belongs to a page that is supposed to be gone.
  putAway(true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test.each([
  [{ cores: 8 }, "high"],
  [{ cores: 4 }, "medium"],
  [{ cores: 8, touch: true }, "medium"],
  [{ cores: 4, touch: true }, "low"],
  [IPHONE, "low"],
])("starts from what the device says about itself: %o", (what, level) => {
  device(what);
  expect(autoQuality()).toBe(level);
});

test("an iPhone gets the better picture after one smooth game, and not during it", () => {
  device(IPHONE);
  const trial = watch(60);
  trial.end();
  expect(autoQuality()).toBe("medium");
});

test.each([
  ["held at 30 to save the battery", 30, false],
  ["smooth only because it was drawn with fewer pixels", 60, true],
])("an iPhone stays on Low when it was %s", (_, fps, eased) => {
  device(IPHONE);
  watch(fps, { eased }).end();
  expect(autoQuality()).toBe("low");
});

test("a short look proves nothing", () => {
  device(IPHONE);
  watch(60, { minutes: 0.8 }).end();
  expect(autoQuality()).toBe("low");
});

test("a phone that says it is slow stays on Low, however smooth", () => {
  device({ cores: 4, touch: true });
  watch(60).end();
  expect(autoQuality()).toBe("low");
});

test("a computer that stutters gets the next lower level, for a month", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  device({ cores: 8 });
  watch(20).end();
  expect(autoQuality()).toBe("medium");
  watch(20).end();
  expect(autoQuality()).toBe("low");
  watch(20).end();
  expect(autoQuality()).toBe("low");
  vi.setSystemTime(Date.now() + 31 * DAY);
  expect(autoQuality()).toBe("high");
});

test("an iPhone that can't carry the better picture goes back to Low and stays there", () => {
  device(IPHONE);
  watch(60).end();
  watch(20).end();
  expect(autoQuality()).toBe("low");
  watch(60).end();
  expect(autoQuality()).toBe("low");
});

test("an iPhone that loses its smoothness with the better picture goes back for a week", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  device(IPHONE);
  watch(60).end();
  watch(55).end();
  expect(autoQuality()).toBe("medium");
  watch(30).end();
  expect(autoQuality()).toBe("low");
  vi.setSystemTime(Date.now() + 8 * DAY);
  expect(autoQuality()).toBe("medium");
  watch(20).end();
  vi.setSystemTime(Date.now() + 8 * DAY);
  expect(autoQuality()).toBe("low");
});

test("what Automatic learned outlives a try by hand", () => {
  device({ cores: 8, touch: true });
  watch(20).end();
  new PictureTrial("high");
  putAway(false);
  // That page died.
  new PictureTrial("auto").end();
  expect(autoQuality()).toBe("low");
});

test("two pictures a second is slow too, and a replaced picture teaches nothing", () => {
  device({ cores: 8, touch: true });
  const old = watch(60);
  old.end();
  old.lost();
  expect(autoQuality()).toBe("medium");
  watch(2).end();
  expect(autoQuality()).toBe("low");
});

test("a level the player chose is not judged", () => {
  device({ cores: 8 });
  const trial = new PictureTrial("high");
  trial.ready();
  for (let i = 0; i < 2400; i++) trial.sample(1 / 20, false);
  trial.lost();
  trial.end();
  expect(autoQuality()).toBe("high");
});

test("a page that died is reported, and a phone gets the lighter picture", () => {
  device(IPHONE);
  watch(60).end();
  new PictureTrial("auto");
  expect(sendEvent).not.toHaveBeenCalled();

  // The page is gone without a word. The next one finds out.
  const next = new PictureTrial("auto");
  expect(sendEvent).toHaveBeenCalledExactlyOnceWith("broadcast_page_died", {
    quality: "medium",
    stage: "loading",
  });
  // This very picture, not only the one after it.
  expect(next.level).toBe("low");
  next.end();
});

test("a computer's page that ended says nothing about its picture", () => {
  device({ cores: 8 });
  watch(60);
  watch(60).end();
  expect(sendEvent).toHaveBeenCalledWith("broadcast_page_died", {
    quality: "high",
    stage: "playing",
  });
  expect(autoQuality()).toBe("high");
});

test.each([
  ["was put away", () => putAway(true)],
  ["was closed", () => window.dispatchEvent(new Event("pagehide"))],
])("a page that %s did not die", (_, leave) => {
  device(IPHONE);
  watch(60);
  leave();
  new PictureTrial("auto").end();
  expect(sendEvent).not.toHaveBeenCalled();
  expect(autoQuality()).toBe("medium");
});

test("graphics lost in front of the viewer count on a phone, in the background not", () => {
  device({ cores: 8, touch: true });
  let now = 100_000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const trial = new PictureTrial("auto");
  putAway(true);
  trial.lost();
  expect(autoQuality()).toBe("medium");
  putAway(false);
  // Taken in the background, noticed on the way back.
  trial.lost();
  expect(autoQuality()).toBe("medium");
  now += 10_000;
  trial.lost();
  expect(autoQuality()).toBe("low");
  trial.end();
});

test("works without storage, and with nonsense in it", () => {
  device(IPHONE);
  localStorage.setItem(PICTURE_LEVEL_KEY, "null");
  expect(autoQuality()).toBe("low");
  localStorage.setItem(PICTURE_LEVEL_KEY, "{oops");
  expect(autoQuality()).toBe("low");
  const full = () => {
    throw new Error("full");
  };
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: full });
  watch(60).end();
  expect(autoQuality()).toBe("low");
});
