import { sendEvent } from "@shared/utils/analytics";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { BROADCAST_SETTINGS_KEY } from "../components/settings";
import { PAGE_DEATHS_KEY } from "./pageDeaths";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

let hidden = false;
let away: (() => void)[] = [];

const device = ({ cores = 4, touch = true } = {}) => {
  vi.stubGlobal("navigator", { ...navigator, hardwareConcurrency: cores });
  vi.stubGlobal("matchMedia", () => ({ matches: touch }));
};
const choose = (settings: object) =>
  localStorage.setItem(BROADCAST_SETTINGS_KEY, JSON.stringify(settings));
const settings = () => JSON.parse(localStorage.getItem(BROADCAST_SETTINGS_KEY) ?? "{}");
const setHidden = (value: boolean) => {
  hidden = value;
  document.dispatchEvent(new Event("visibilitychange"));
};

/** What a page knows ends with it. */
const newPage = async () => {
  vi.resetModules();
  return { ...(await import("./pageDeaths")), ...(await import("../components/settings")) };
};
const { sanitizeBroadcastSettings } = await import("../components/settings");

/** A picture as the settings ask for it. */
const openPicture = async () => {
  const { pictureOpens } = await newPage();
  const { autoQuality } = await import("./pictureLevel");
  const { quality, renderScale } = sanitizeBroadcastSettings(settings());
  const drawn = quality === "auto" ? autoQuality() : quality;
  return pictureOpens(drawn, renderScale);
};

/** A page asks how to go on, shows its picture, and dies without a word after some seconds. */
const pageDies = async (after = 5, loading = 0) => {
  const comeback = await nextPage();
  if (comeback !== "without") {
    const picture = await openPicture();
    vi.advanceTimersByTime(loading * 1000);
    picture.update({ stage: "playing", loaded: 100 });
    vi.advanceTimersByTime(after * 1000);
  }
  // Its timers and listeners die with it.
  vi.clearAllTimers();
  away.forEach((remove) => remove());
  away = [];
  return comeback;
};
const nextPage = async () => (await newPage()).comeBack();

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.mocked(sendEvent).mockClear();
  sessionStorage.clear();
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  for (const target of [document, window]) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, "addEventListener").mockImplementation((...args: unknown[]) => {
      const [type, listener] = args as [string, EventListener];
      add(type, listener);
      away.push(() => target.removeEventListener(type, listener));
    });
  }
  device();
});
afterEach(() => {
  away.forEach((remove) => remove());
  away = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Reported from an iPhone: "It is infinite looping reloading the page". */
test("Ultra at 125% on a phone ends the page once, not over and over", async () => {
  choose({ quality: "ultra", renderScale: 125, captions: false });
  expect(await pageDies()).toBeNull();
  expect(await pageDies()).toBe("lighter");
  // Everything else the player chose stays.
  expect(settings()).toEqual({ quality: "auto", renderScale: 100, captions: false });
  expect(await nextPage()).toBe("without");
  // Reloading must not lead back into it.
  expect(await nextPage()).toBe("without");
  vi.advanceTimersByTime(25 * 60 * 60 * 1000);
  expect(await nextPage()).toBeNull();
});

test("reports what was being drawn, once", async () => {
  choose({ quality: "high", renderScale: 75 });
  const picture = await openPicture();
  picture.update({ loaded: 65 });
  picture.update({ resolution: 125 });
  await nextPage();
  await nextPage();
  const drawn = { quality: "high", resolution: 125, loaded: 65, stage: "loading", lasted: false };
  expect(sendEvent).toHaveBeenCalledExactlyOnceWith("broadcast_page_died", drawn);
});

test("choosing TV before a game opens is enough to get 3D back", async () => {
  await pageDies();
  // The page where a game is set up asks too, and doesn't show the answer.
  const { allowPicture, comeBack } = await newPage();
  expect(comeBack()).toBe("without");
  allowPicture();
  expect(comeBack()).toBeNull();
});

test("3D chosen again after that is tried, and given up again if it dies", async () => {
  await pageDies();
  expect(await nextPage()).toBe("without");
  const { allowPicture, comeBack, comebackShown } = await newPage();
  comeBack();
  comebackShown();
  allowPicture();
  expect(comeBack()).toBeNull();
  await openPicture();
  expect(await nextPage()).toBe("without");
});

test("a page that ends after a while was no trap: only Automatic learns from it", async () => {
  device({ cores: 8 });
  choose({ quality: "auto", renderScale: 75 });
  await pageDies(70);
  expect(await nextPage()).toBeNull();
  expect(sendEvent).toHaveBeenCalledWith(
    "broadcast_page_died",
    expect.objectContaining({ quality: "medium", lasted: true }),
  );
  expect(settings()).toEqual({ quality: "auto", renderScale: 75 });
  const { autoQuality } = await import("./pictureLevel");
  expect(autoQuality()).toBe("low");
});

test("Ultra that ends a phone's page after a while is not opened again", async () => {
  device({ cores: 8 });
  choose({ quality: "ultra", renderScale: 100 });
  await pageDies(200);
  expect(await nextPage()).toBe("lighter");
  expect(settings()).toEqual({ quality: "auto", renderScale: 100 });
});

test("a slow phone that loads for a minute and then dies is trapped all the same", async () => {
  choose({ quality: "high" });
  await pageDies(3, 90);
  expect(await pageDies(3, 90)).toBe("lighter");
  expect(await nextPage()).toBe("without");
});

test("a picture that lasted starts the count again", async () => {
  choose({ quality: "ultra" });
  await pageDies();
  expect(await pageDies(70)).toBe("lighter");
  expect(await nextPage()).toBeNull();
  choose({ quality: "ultra" });
  await pageDies();
  expect(await nextPage()).toBe("lighter");
});

test.each([
  [{ cores: 4 }, { quality: "low", renderScale: 125 }, { quality: "low", renderScale: 100 }],
  [{ cores: 4 }, { quality: "auto", renderScale: 125 }, { quality: "auto", renderScale: 100 }],
  [{ cores: 8 }, { quality: "high", renderScale: 50 }, { quality: "auto", renderScale: 50 }],
  // What was too much for the page is too much for Automatic too.
  [{ cores: 8 }, { quality: "auto" }, { quality: "auto", renderScale: 100 }],
  [
    { cores: 8, touch: false },
    { quality: "medium", renderScale: 75 },
    { quality: "low", renderScale: 75 },
  ],
  [{ cores: 8, touch: false }, { quality: "auto" }, { quality: "medium", renderScale: 100 }],
])("the next picture is lighter, never heavier: %o %o", async (what, before, after) => {
  device(what);
  choose(before);
  await pageDies();
  expect(await nextPage()).toBe("lighter");
  expect(settings()).toEqual(after);
});

test("goes on without 3D when there is nothing lighter", async () => {
  choose({ quality: "low", renderScale: 75 });
  await pageDies();
  expect(await nextPage()).toBe("without");
});

test.each([
  ["reloaded or closed", () => window.dispatchEvent(new Event("pagehide"))],
  [
    "left, which also tells whether it can be seen",
    () => {
      window.dispatchEvent(new Event("pagehide"));
      document.dispatchEvent(new Event("visibilitychange"));
    },
  ],
  ["put in the background", () => setHidden(true)],
])("a page that was %s did not die", async (_, leave) => {
  choose({ quality: "ultra" });
  await openPicture();
  leave();
  // Nothing may bring the mark back.
  vi.advanceTimersByTime(10_000);
  expect(await nextPage()).toBeNull();
  expect(settings()).toEqual({ quality: "ultra" });
});

test("one that the browser kept, showed again and that then died did", async () => {
  choose({ quality: "ultra" });
  await openPicture();
  window.dispatchEvent(new Event("pagehide"));
  window.dispatchEvent(new Event("pageshow"));
  expect(await nextPage()).toBe("lighter");
});

test("one that came back to the front and died did", async () => {
  choose({ quality: "ultra" });
  await openPicture();
  setHidden(true);
  setHidden(false);
  expect(await nextPage()).toBe("lighter");
});

test("leaving the picture for Radio clears the mark", async () => {
  choose({ quality: "ultra" });
  (await openPicture()).end();
  expect(await nextPage()).toBeNull();
});

test("a second window doesn't take a living one for dead, on a tablet either", async () => {
  choose({ quality: "ultra" });
  await openPicture();
  vi.advanceTimersByTime(20_000);
  sessionStorage.clear();
  expect(await nextPage()).toBeNull();
  // Its browser was closed for good, and a new tab opened later.
  vi.clearAllTimers();
  vi.setSystemTime(Date.now() + 60_000);
  expect(await nextPage()).toBe("lighter");
});

test("a computer's tab that died comes back lighter; another window's death says nothing", async () => {
  device({ cores: 8, touch: false });
  choose({ quality: "ultra" });
  await openPicture();
  const mine = sessionStorage.getItem("broadcastTab")!;
  sessionStorage.clear();
  vi.clearAllTimers();
  vi.setSystemTime(Date.now() + 60_000);
  expect(await nextPage()).toBeNull();
  sessionStorage.setItem("broadcastTab", mine);
  expect(await nextPage()).toBe("lighter");
});

test("gives the same answer until it was shown, and never takes its own mark for a death", async () => {
  choose({ quality: "ultra" });
  await openPicture();
  const { comeBack, comebackShown, pictureOpens } = await newPage();
  expect(comeBack()).toBe("lighter");
  expect(comeBack()).toBe("lighter");
  comebackShown();
  pictureOpens("low", 100);
  expect(comeBack()).toBeNull();
});

test("plays on when nothing can be stored", async () => {
  const full = () => {
    throw new Error("full");
  };
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: full });
  vi.stubGlobal("sessionStorage", { getItem: full, setItem: full });
  (await openPicture()).end();
  expect(await nextPage()).toBeNull();
});
