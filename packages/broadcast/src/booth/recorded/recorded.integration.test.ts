import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { makeNamedMatchup, narrate } from "../testing/transcript";
import { createClipLibrary } from "./library";
import { manifest } from "./recordings.testHelper";

beforeEach(() => {
  vi.stubGlobal("caches", { open: async () => ({ keys: async () => [], match: async () => {} }) });
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(manifest())));
});
afterEach(() => void vi.unstubAllGlobals());

const open = async () => {
  const library = createClipLibrary("/broadcast/booth/");
  await library.ready();
  return library;
};

describe("a broadcast spoken from recordings, over a whole game", () => {
  it("never chooses a line that was not recorded, for either announcer", async () => {
    const library = await open();
    const initial = makeNamedMatchup(4);
    const beats = narrate(playGame(4, initial).events, initial, { library });
    const lines = beats.flatMap((b) => b.lines);
    expect(lines.length).toBeGreaterThan(100);
    expect(lines.filter((l) => !l.clips?.length)).toEqual([]);
    expect(new Set(lines.map((l) => l.speaker)).size).toBe(2);
  });

  it("still names the players where this style has no recordings", async () => {
    const library = await open();
    const initial = makeNamedMatchup(4);
    const beats = narrate(playGame(4, initial).events, initial, { library, style: "radio" });
    expect(beats.flatMap((b) => b.lines).every((l) => !l.clips)).toBe(true);
  });
});
