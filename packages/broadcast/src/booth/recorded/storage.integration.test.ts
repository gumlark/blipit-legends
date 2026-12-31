import { afterEach, expect, it, vi } from "vitest";

import { onOutOfSpace } from "@storage/deviceSpace";

import { speaker } from "../../../test/speaker.testHelper";
import { createRecordedVoice } from "./engine";
import { createClipLibrary } from "./library";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("reports storage trouble as announcer audio and continues calling the game", async () => {
  vi.useFakeTimers();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  const put = vi.fn(async () => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  vi.stubGlobal("caches", {
    open: async () => ({ keys: async () => [], match: async () => undefined, put }),
  });
  const list = {
    styles: ["television"],
    clips: { play_by_play: { "foul ball": "foul", "base hit": "hit" }, color: {} },
  };
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith(".json")
      ? Response.json(list)
      : new Response(url, { headers: { "content-type": "audio/mpeg" } }),
  );
  const library = createClipLibrary("/broadcast/booth/");
  await library.ready();
  const voice = createRecordedVoice(library, speaker().output);
  const hears = () =>
    voice.speak(
      {
        speaker: "play_by_play",
        text: "Foul ball.",
        energy: "calm",
        priority: 10,
        clips: library.find("play_by_play", "Foul ball.") ?? [],
      },
      new AbortController().signal,
    );
  const notify = vi.fn();
  const stop = onOutOfSpace(notify);
  try {
    for (let i = 0; i < 12; i++) expect(await hears()).toBe(true);
    await vi.advanceTimersByTimeAsync(800);
    expect(put).toHaveBeenCalled();
    expect(notify.mock.calls).toEqual([["announcers"]]);
    expect(await hears()).toBe(true);
  } finally {
    stop();
    voice.dispose();
    await vi.advanceTimersByTimeAsync(400);
  }
});
