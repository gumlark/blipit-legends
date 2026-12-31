import { afterEach, expect, it, vi } from "vitest";

import { GraphicsLost, NeverCame, whyFailed } from "./downloadProblem";

afterEach(() => vi.restoreAllMocks());

const NOT_DOWNLOADED = /^3D didn't download/;
const NOT_WORKING = /^The 3D picture isn't working/;

it.each([
  ["a file that the server didn't give", new Error("players.glb (503)"), NOT_DOWNLOADED],
  ["a lost connection", new TypeError("Failed to fetch"), NOT_DOWNLOADED],
  ["a crash", new TypeError("scene.load is not a function"), NOT_WORKING],
  ["a picture that never came", new NeverCame("drawing"), NOT_WORKING],
  ["graphics that went away", new GraphicsLost("gone"), NOT_WORKING],
])("says what is true of %s", (_, error, words) => {
  expect(whyFailed(error)).toMatch(words);
});

it("blames being offline only for what couldn't be downloaded", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  expect(whyFailed(new TypeError("Failed to fetch"))).toMatch(/^You're offline/);
  expect(whyFailed(new GraphicsLost("gone"))).toMatch(NOT_WORKING);
});
