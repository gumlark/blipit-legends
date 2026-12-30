import { existsSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PICTURES } from "./homePicture";

/** What the home page shows once the app has been opened anew. */
const open = async () => {
  vi.resetModules();
  const { homePicture } = await import("./homePicture");
  expect(homePicture()).toBe(homePicture());
  return homePicture();
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it("shows every picture in turn, one for each time the app opens", async () => {
  const shown = [];
  for (let i = 0; i <= PICTURES.length; i++) shown.push(await open());
  expect(shown).toEqual([...PICTURES, PICTURES[0]]);
});

it("starts over after a name it doesn't know", async () => {
  localStorage.setItem("homePicture", "gone");
  expect(await open()).toBe(PICTURES[0]);
});

it("still has a picture where the browser blocks storage", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  expect(await open()).toBe(PICTURES[0]);
});

it.each(PICTURES)("has both files of the %s", (name) => {
  for (const file of [name, `${name}-phone`]) {
    expect(existsSync(`public/images/home/${file}.webp`)).toBe(true);
  }
});
