import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { onOutOfSpace } from "@storage/deviceSpace";

import { BOOTH_CACHE } from "../../offline/cacheNames";
import { handInnings } from "../testing/handInnings";
import { makeNamedMatchup, narrate } from "../testing/transcript";
import type { BoothLine } from "../types";
import { createVoiceEngine } from "../voice/index";
import type { VoicePack } from "../voice/pack";
import { BANTER } from "../writer/banter/index";
import { createCommentaryWriter } from "../writer/index";
import { createRecordedVoice } from "./engine";
import type { ClipLibrary, RecordedManifest } from "./library";
import { createClipLibrary, keyOf, sentencesOf } from "./library";
import type { GameRecordings } from "./oneVoice";
import { forOneGame } from "./oneVoice";

const HERE = "/broadcast/booth/";
const absolute = (url: string) => new URL(url, location.href).href;

const CALLS = [
  "Oh and one.",
  "One and two.",
  "Just misses.",
  "Foul ball.",
  "Swing and a miss, strike three!",
  "Called strike.",
  "Base hit!",
  "One out.",
  "Two down.",
];
const banter = BANTER.slice(0, 40).flatMap((exchange) => exchange.lines);

let alternates: RecordedManifest["alternates"];
const starterOf = ({ styles, clips, names }: RecordedManifest): RecordedManifest => {
  const common = (calls: Record<string, string>) =>
    Object.fromEntries(Object.entries(calls).filter(([, stem]) => !names?.includes(stem)));
  return {
    styles,
    clips: { play_by_play: common(clips.play_by_play), color: common(clips.color) },
  };
};
const manifest = (): RecordedManifest => {
  const clips: RecordedManifest["clips"] = { play_by_play: {}, color: {} };
  CALLS.forEach((text, i) => (clips.play_by_play[keyOf(text)] = `w${i}`));
  banter.forEach(({ speaker, text }, i) => (clips[speaker][keyOf(text)] = `b${i}`));
  clips.play_by_play["here's nash"] = "nash";
  clips.play_by_play["here's ortiz"] = "ortiz";
  if (alternates) clips.color["foul ball"] = "jim";
  return { styles: ["television"], clips, names: ["nash", "ortiz"], alternates };
};

/** Just enough of Cache Storage. */
let saved: Map<string, Response>;
let fetched: string[];
let online: boolean;
let controlled: boolean;
let writes: string[];
let missing: Set<string>;
/** The lists are read from the device when it is offline, and are only there once they were saved. */
let listsOnDevice: boolean;
/** The site has not been given its small list yet. */
let noStarterList: boolean;
/** Files that never arrive. */
let stuck: Set<string>;

beforeEach(() => {
  alternates = undefined;
  saved = new Map();
  fetched = [];
  online = true;
  controlled = false;
  writes = [];
  missing = new Set();
  listsOnDevice = false;
  noStarterList = false;
  stuck = new Set();
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.stubGlobal("caches", {
    open: async (name: string) => {
      expect(name).toBe(BOOTH_CACHE);
      return {
        match: async (url: string) => saved.get(url),
        put: async (url: string, response: Response) => {
          writes.push(url);
          saved.set(url, response);
        },
        keys: async () => [...saved.keys()].map((url) => ({ url })),
        delete: async ({ url }: { url: string }) => saved.delete(url),
      };
    },
  });
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    if (stuck.has(url)) return new Promise(() => undefined);
    // The list is kept by the service worker, along with whatever clips were saved.
    if (url.endsWith(".json")) {
      if (listsOnDevice && !online) {
        const kept = saved.get(absolute(url));
        if (!kept) throw new TypeError("offline");
        return kept.clone();
      }
      const isSmall = url.endsWith("starter.json");
      if (missing.has(url) || (isSmall && noStarterList)) return new Response("<html>");
      return new Response(JSON.stringify(isSmall ? starterOf(manifest()) : manifest()));
    }
    if (!online && !saved.has(absolute(url))) throw new TypeError("offline");
    // Unknown addresses answer with the app's own page.
    if (missing.has(url))
      return new Response("<html>", { headers: { "content-type": "text/html" } });
    // Mirror CacheFirst on a visit controlled by the worker.
    const cached = saved.get(absolute(url));
    if (controlled && cached) return cached.clone();
    const audio = new Response(url, { headers: { "content-type": "audio/mpeg" } });
    if (controlled) saved.set(absolute(url), audio.clone());
    return audio;
  });
  return () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
});
afterEach(() => vi.useRealTimers());

const open = async () => {
  const library = createClipLibrary(HERE);
  await library.ready();
  return library;
};
const said = (text: string, clips: string[] | null = null): BoothLine => ({
  speaker: "play_by_play",
  text,
  energy: "calm",
  priority: 10,
  ...(clips ? { clips } : {}),
});
/** Can Walt say this? */
const says = (library: ClipLibrary, text: string) => library.find("play_by_play", text) !== null;
const never = () => new AbortController().signal;

/** A mixer channel that plays every clip in an instant. */
const speaker = () => {
  const played = vi.fn();
  const param = { value: 1, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() };
  const context = {
    currentTime: 0,
    decodeAudioData: async (bytes: ArrayBuffer) => ({
      duration: 1,
      url: new TextDecoder().decode(bytes),
    }),
    createGain: () => ({ gain: param, connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => {
      const source = {
        buffer: null as { url: string } | null,
        onended: null as (() => void) | null,
        connect: vi.fn(),
        stop: vi.fn(),
        start: () => {
          played(source.buffer?.url);
          queueMicrotask(() => source.onended?.());
        },
      };
      return source;
    },
  };
  return { played, param, output: () => ({ context }) as unknown as AudioNode };
};

describe("the list of recordings", () => {
  it("finds a line whole, or puts it together sentence by sentence", async () => {
    const library = await open();
    expect(library.covers("television")).toBe(true);
    expect(library.covers("radio")).toBe(false);
    expect(library.find("play_by_play", "Just misses. One and two.")).toEqual([
      `${HERE}w2.mp3`,
      `${HERE}w1.mp3`,
    ]);
    const whole = banter.find(({ text }) => sentencesOf(text).length > 1);
    expect(whole && library.find(whole.speaker, whole.text)).toHaveLength(1);
  });

  it("has nothing for a line with one sentence that was never recorded", async () => {
    const library = await open();
    expect(library.find("play_by_play", "Just misses. Yogi Vega steps in.")).toBeNull();
    expect(library.find("color", "Just misses.")).toBeNull();
  });
});

describe("the small list of the starter", () => {
  const FULL = `${HERE}manifest.json`;
  const SMALL = `${HERE}starter.json`;
  const MANY = 120;
  const originals = () => Object.values(manifest().clips).flatMap((c) => Object.values(c));
  const keep = (stems: string[]) =>
    stems.forEach((stem) => {
      const headers = { "content-type": "audio/mpeg" };
      saved.set(absolute(`${HERE}${stem}.mp3`), new Response(stem, { headers }));
    });
  const keepList = (url: string, list: RecordedManifest) =>
    saved.set(absolute(url), new Response(JSON.stringify(list)));
  const common = () => originals().filter((stem) => !manifest().names?.includes(stem));
  const hears = (library: ClipLibrary, voice: ReturnType<typeof createRecordedVoice>) =>
    voice.speak(said("Foul ball.", library.find("play_by_play", "Foul ball.")), never());

  it("leaves fractional gain to the mixer and silences the player at zero", async () => {
    const library = await open();
    const { param, output, played } = speaker();
    const voice = createRecordedVoice(library, output);
    voice.setVolume(0.25);
    expect(await hears(library, voice)).toBe(true);
    expect(param.value).toBe(1);
    voice.setVolume(0);
    expect(await hears(library, voice)).toBe(false);
    expect(played).toHaveBeenCalledTimes(1);
    voice.dispose();
  });

  it("reports storage trouble as announcer audio and continues calling the game", async () => {
    vi.useFakeTimers();
    const library = await open();
    const voice = createRecordedVoice(library, speaker().output);
    const notify = vi.fn();
    const stop = onOutOfSpace(notify);
    const openCache = caches.open;
    vi.spyOn(caches, "open").mockImplementation(async (name) => ({
      ...(await openCache(name)),
      put: async () => {
        throw new DOMException("Full", "QuotaExceededError");
      },
    }));
    try {
      for (let i = 0; i < 12; i++) await hears(library, voice);
      await vi.advanceTimersByTimeAsync(800);
      expect(notify.mock.calls).toEqual([["announcers"]]);
      expect(await hears(library, voice)).toBe(true);
    } finally {
      stop();
      voice.dispose();
      // Let the pending quiet interval release the cache before restoring real time.
      await vi.advanceTimersByTimeAsync(400);
    }
  });

  it.each([408, 429, 503, 404])(
    "continues past HTTP %i and retries only temporary failures",
    async (status) => {
      vi.useFakeTimers();
      const library = await open();
      const voice = createRecordedVoice(library, speaker().output);
      const usual = fetch;
      const failed = HERE + "w0.mp3";
      let attempts = 0;
      vi.stubGlobal("fetch", (url: string) =>
        url === failed && ++attempts === 1
          ? Promise.resolve(new Response(null, { status }))
          : usual(url),
      );
      for (let i = 0; i < 12; i++) await hears(library, voice);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(attempts).toBe(1);
      expect(saved.has(absolute(failed))).toBe(false);
      expect(saved.has(absolute(HERE + "nash.mp3"))).toBe(true);
      await hears(library, voice);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(attempts).toBe(status === 404 ? 1 : 2);
      expect(saved.has(absolute(failed))).toBe(status !== 404);
      expect(fetched.filter((url) => url === HERE + "nash.mp3")).toHaveLength(1);
      voice.dispose();
    },
  );

  it("begins a game offline with the starter alone, and learns the names once it is online", async () => {
    listsOnDevice = true;
    online = false;
    keep(common());
    keepList(SMALL, starterOf(manifest()));
    expect(common().length).toBeGreaterThanOrEqual(MANY);
    const library = await open();
    expect(library.covers("television")).toBe(true);
    expect(library.isComplete()).toBe(false);
    expect(says(library, "Foul ball.")).toBe(true);
    expect(says(library, "Here's Nash.")).toBe(false);
    online = true;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(library.isComplete()).toBe(true));
    expect(says(library, "Here's Nash.")).toBe(true);
    expect(library.covers("television")).toBe(true);
  });

  it("uses the full list offline once it is on the device, with the names that are saved", async () => {
    listsOnDevice = true;
    online = false;
    keep([...common(), "nash"]);
    keepList(SMALL, starterOf(manifest()));
    keepList(FULL, manifest());
    const library = await open();
    expect(library.isComplete()).toBe(true);
    expect(says(library, "Here's Nash.")).toBe(true);
    expect(says(library, "Here's Ortiz.")).toBe(false);
  });

  it("goes on offline with what version 4.0.0 saved, which had no small list", async () => {
    listsOnDevice = true;
    online = false;
    keep([...common(), "nash"]);
    keepList(FULL, manifest());
    const library = await open();
    expect(library.covers("television")).toBe(true);
    expect(library.isComplete()).toBe(true);
    expect(says(library, "Here's Nash.")).toBe(true);
  });

  it("adds the small list to what 4.0.0 saved, and fetches and deletes no recording for it", async () => {
    vi.useFakeTimers();
    keep(originals());
    keepList(FULL, manifest());
    controlled = true;
    const library = await open();
    const voice = createRecordedVoice(library, speaker().output);
    writes = [];
    for (let i = 0; i < 12; i++) await hears(library, voice);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(writes.sort()).toEqual([FULL, SMALL].map(absolute).sort());
    expect(originals().every((stem) => saved.has(absolute(`${HERE}${stem}.mp3`)))).toBe(true);
    voice.dispose();
  });

  it("begins with the small list when the full one is slow, and joins it when it comes", async () => {
    vi.useFakeTimers();
    let deliver = (_: Response) => undefined as void;
    const usual = fetch;
    vi.stubGlobal("fetch", (url: string) =>
      url === FULL ? new Promise<Response>((resolve) => (deliver = resolve)) : usual(url),
    );
    const library = createClipLibrary(HERE);
    const isReady = vi.fn();
    void library.ready().then(isReady);
    await vi.advanceTimersByTimeAsync(2900);
    expect(isReady).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(isReady).toHaveBeenCalled();
    expect(says(library, "Foul ball.")).toBe(true);
    expect(library.isComplete()).toBe(false);
    deliver(new Response(JSON.stringify(manifest())));
    await vi.advanceTimersByTimeAsync(0);
    expect(says(library, "Here's Nash.")).toBe(true);
  });

  it("saves the starter with its list, and deletes nothing, while the full list can't be had", async () => {
    vi.useFakeTimers();
    missing.add(FULL);
    keep(["nash"]);
    const library = await open();
    expect(library.isComplete()).toBe(false);
    const voice = createRecordedVoice(library, speaker().output);
    for (let i = 0; i < 12; i++) await hears(library, voice);
    await vi.advanceTimersByTimeAsync(120_000);
    expect([...saved.keys()].sort()).toEqual(
      [...[...common(), "nash"].map((stem) => `${HERE}${stem}.mp3`), SMALL].map(absolute).sort(),
    );
    // The full list is back: the next line of the game gets the rest.
    missing.delete(FULL);
    await hears(library, voice);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(saved.has(absolute(FULL))).toBe(true);
    expect(saved.has(absolute(`${HERE}ortiz.mp3`))).toBe(true);
    voice.dispose();
  });

  it("does without the small list on a site that has none", async () => {
    noStarterList = true;
    const library = await open();
    expect(library.isComplete()).toBe(true);
    expect(says(library, "Here's Nash.")).toBe(true);
  });
});

describe("alternate takes", () => {
  const mp3 = (stem: string) => HERE + stem + ".mp3";
  const foul = (library: ClipLibrary, who: BoothLine["speaker"] = "play_by_play") => ({
    ...said("Foul ball.", library.find(who, "Foul ball.")),
    speaker: who,
  });
  beforeEach(() => {
    alternates = {
      play_by_play: { "foul ball": ["walt2", "walt3"], "one out": ["unused"] },
      color: { "foul ball": ["jim2"] },
    };
  });

  it("rotates separately for each announcer only after playback, keeping the writer and captions intact", async () => {
    const library = await open();
    const { played, output } = speaker();
    const voice = createRecordedVoice(library, output, { keep: false });
    const line = foul(library);
    expect(fetched).toEqual([library.starterList, library.list]);
    for (let i = 0; i < 4; i++) {
      expect(foul(library)).toEqual(line);
      await voice.prepare(line);
      await voice.prepare(line);
      expect(await voice.speak(line, never())).toBe(true);
      expect(await voice.speak(foul(library, "color"), never())).toBe(true);
    }
    expect(played.mock.calls.flat()).toEqual(
      ["w3", "jim", "walt2", "jim2", "walt3", "jim", "w3", "jim2"].map(mp3),
    );
    expect(line).toMatchObject({ text: "Foul ball.", clips: [mp3("w3")] });
    voice.dispose();
  });

  it("varies a once-per-game Jim reply across games but starts a fresh session on the original", async () => {
    const text = "Is there.";
    alternates = { color: { [keyOf(text)]: ["reply2", "reply3"] } };
    const library = await open();
    const { played, output } = speaker();
    const original = library.find("color", text) ?? [];
    expect(original).toHaveLength(1);
    for (const pack of [library, library, await open(), library, library]) {
      const game = forOneGame(pack);
      const voice = createRecordedVoice(game, output, { keep: false });
      const reply = { ...said(text, game.find("color", text)), speaker: "color" as const };
      const before = fetched.length;
      await voice.prepare(reply);
      expect(fetched.slice(before)).toEqual(original);
      expect(await voice.speak(reply, never())).toBe(true);
      expect(reply).toMatchObject({ text, clips: original });
      voice.dispose();
    }
    expect(played.mock.calls.flat()).toEqual([
      ...original,
      mp3("reply2"),
      ...original,
      mp3("reply3"),
      ...original,
    ]);
  });

  it("ignores a late finish from an older booth and a cancelled multi-clip line", async () => {
    const library = await open();
    const { played, output } = speaker();
    const booth = () => createRecordedVoice(forOneGame(library), output, { keep: false });
    const first = booth();
    const line = foul(library);
    first.setPaused(true);
    const late = first.speak(line, never());
    const current = booth();
    expect(await current.speak(line, never())).toBe(true);
    expect(await current.speak(line, never())).toBe(true);
    first.setPaused(false);
    expect(await late).toBe(true);
    first.dispose();
    current.dispose();

    const cancelled = booth();
    const stop = new AbortController();
    played.mockImplementation((url: string) => {
      if (url === mp3("w7")) stop.abort();
    });
    const words = "Foul ball. One out.";
    expect(
      await cancelled.speak(said(words, library.find("play_by_play", words)), stop.signal),
    ).toBe(false);
    cancelled.dispose();
    const next = booth();
    expect(await next.speak(line, never())).toBe(true);
    expect(played.mock.calls.flat()).toEqual(
      ["w3", "walt2", "w3", "walt3", "w7", "walt3"].map(mp3),
    );
    next.dispose();
  });

  it("plays the cached Jim original across games when offline without his alternate", async () => {
    saved.set(absolute(mp3("jim")), new Response());
    online = false;
    const library = await open();
    const { played, output } = speaker();
    for (let i = 0; i < 2; i++) {
      const voice = createRecordedVoice(forOneGame(library), output, { keep: false });
      expect(await voice.speak(foul(library, "color"), never())).toBe(true);
      voice.dispose();
    }
    expect(played.mock.calls.flat()).toEqual([mp3("jim"), mp3("jim")]);
    expect(fetched).not.toContain(mp3("jim2"));
  });

  it("keeps startup independent, prioritizes the starter and active roster, then completes every take", async () => {
    vi.useFakeTimers();
    const library = await open();
    const voice = createRecordedVoice(library, speaker().output);
    const ortiz = said("Here's Ortiz.", library.find("play_by_play", "Here's Ortiz."));
    await voice.speak(ortiz, never());
    for (let i = 0; i < 11; i++) await voice.speak(foul(library), never());
    expect(new Set(fetched)).toEqual(
      new Set([library.starterList, library.list, ...["ortiz", "w3", "walt2", "walt3"].map(mp3)]),
    );
    const starter = library.all().filter((url) => !library.isName(url));
    // With its own list the starter is enough for a game offline. The full list comes next.
    await vi.advanceTimersByTimeAsync(400 * (starter.length + 1));
    expect(saved.has(absolute(library.starterList))).toBe(true);
    expect(saved.has(absolute(library.list))).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(saved.has(absolute(library.list))).toBe(true);
    expect(saved.has(absolute(mp3("walt2")))).toBe(true);
    expect(saved.has(absolute(mp3("walt3")))).toBe(true);
    expect(starter.every((url) => saved.has(absolute(url)))).toBe(true);
    expect(fetched).not.toContain(mp3("unused"));
    expect(fetched).not.toContain(mp3("jim2"));
    await vi.advanceTimersByTimeAsync(400);
    expect(saved.has(absolute(mp3("ortiz")))).toBe(true);
    expect(saved.has(absolute(mp3("nash")))).toBe(false);
    await vi.advanceTimersByTimeAsync(120_000);
    expect([...saved.keys()].sort()).toEqual(
      [...library.all(), library.starterList, library.list].map(absolute).sort(),
    );
    voice.dispose();
  });

  it("shares a single quiet download across overlapping booths and pauses between files", async () => {
    vi.useFakeTimers();
    const library = await open();
    const booths = [
      createRecordedVoice(forOneGame(library), speaker().output),
      createRecordedVoice(forOneGame(library), speaker().output),
    ];
    for (let i = 0; i < 12; i++)
      await Promise.all(booths.map((voice) => voice.speak(foul(library), never())));
    await vi.advanceTimersByTimeAsync(500);
    expect(fetched.filter((url) => url === mp3("w3"))).toHaveLength(1);
    expect(fetched.filter((url) => url === mp3("walt2"))).toHaveLength(1);
    const requests = fetched.length;
    for (const voice of booths) voice.setPaused(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetched.length).toBe(requests);
    for (const voice of booths) voice.setPaused(false);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetched.filter((url) => url === mp3("w2"))).toHaveLength(1);
    expect(fetched.filter((url) => url === mp3("unused"))).toHaveLength(1);
    expect(saved.size).toBe(library.all().length + 2);
    for (const voice of booths) voice.dispose();
  });

  it.each(["saveData", "low space", "storage denied"])(
    "only fetches what is played with %s",
    async (problem) => {
      vi.useFakeTimers();
      const library = await open();
      const estimate = async () => ({ quota: 8_000_000, usage: 1_000_000 });
      if (problem === "storage denied")
        vi.spyOn(caches, "open").mockRejectedValue(new Error("No cache"));
      else
        vi.stubGlobal(
          "navigator",
          Object.create(
            navigator,
            problem === "saveData"
              ? { connection: { value: { saveData: true } } }
              : { storage: { value: { estimate } } },
          ),
        );
      const voice = createRecordedVoice(library, speaker().output);
      if (problem === "saveData") await voice.prepare(foul(library, "color"));
      for (let i = 0; i < 12; i++) expect(await voice.speak(foul(library), never())).toBe(true);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(fetched).toEqual([
        library.starterList,
        library.list,
        ...["w3", "walt2", "walt3"].map(mp3),
      ]);
      voice.dispose();
    },
  );

  it("stops background work offline and resumes without repeating saved files", async () => {
    vi.useFakeTimers();
    const library = await open();
    const voice = createRecordedVoice(library, speaker().output);
    for (let i = 0; i < 12; i++) await voice.speak(foul(library), never());
    await vi.advanceTimersByTimeAsync(5000);
    online = false;
    const count = fetched.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetched.length).toBe(count);
    online = true;
    await voice.speak(foul(library), never());
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetched.filter((url) => url === mp3("w0"))).toHaveLength(1);
    expect(saved.size).toBe(library.all().length + 2);
    voice.dispose();
  });

  it.each([false, true])(
    "retains heard bytes across offline reload and honors clearance, worker control %s",
    async (worker) => {
      vi.useFakeTimers();
      controlled = worker;
      const library = await open();
      const voice = createRecordedVoice(library, speaker().output);
      const extra = mp3("walt2");
      const at = absolute(extra);
      for (let i = 0; i < 2; i++) await voice.speak(foul(library), never());
      await vi.advanceTimersByTimeAsync(0);
      // Before the starter set is saved, including on the first visit without a worker.
      expect(await saved.get(at)?.clone().text()).toBe(extra);
      expect(writes.filter((url) => url === at)).toHaveLength(worker ? 0 : 1);
      for (let i = 0; i < 10; i++) await voice.speak(foul(library), never());
      await vi.advanceTimersByTimeAsync(120_000);
      expect(fetched.filter((url) => url === extra)).toHaveLength(1);
      expect(saved.has(absolute(library.list))).toBe(true);
      voice.dispose();

      controlled = true;
      online = false;
      const nextGame = async () => {
        const later = await open();
        expect(later.covers("television")).toBe(true);
        const { played, output } = speaker();
        const player = createRecordedVoice(later, output);
        for (let i = 0; i < 2; i++) expect(await player.speak(foul(later), never())).toBe(true);
        await vi.advanceTimersByTimeAsync(0);
        player.dispose();
        return played.mock.calls.flat();
      };
      expect(await nextGame()).toEqual([mp3("w3"), extra]);
      saved.delete(at);
      saved.delete(absolute(mp3("walt3")));
      expect(await nextGame()).toEqual([mp3("w3"), mp3("w3")]);
    },
  );

  it("plays on when the device refuses to cache a take", async () => {
    const library = await open();
    const { played, output } = speaker();
    const voice = createRecordedVoice(library, output);
    const cache = await caches.open(BOOTH_CACHE);
    const denied = vi
      .spyOn(cache, "put")
      .mockRejectedValue(new DOMException("not allowed", "NotAllowedError"));
    vi.spyOn(caches, "open").mockResolvedValue(cache);
    for (let i = 0; i < 2; i++) expect(await voice.speak(foul(library), never())).toBe(true);
    await vi.waitFor(() => expect(denied).toHaveBeenCalledTimes(1));
    expect(played.mock.calls.flat()).toEqual(["w3", "walt2"].map(mp3));
    expect(saved.size).toBe(0);
    voice.dispose();
  });

  it("rejects unknown lines, duplicate takes and paths outside the booth", async () => {
    alternates = {
      play_by_play: { "foul ball": ["w3", "walt2", "walt2", "../outside"], missing: ["other"] },
    };
    const library = await open();
    expect(library.alternates?.(mp3("w3"))).toEqual([mp3("walt2")]);
    expect(library.all()).not.toContain(mp3("other"));
  });

  it("plays cached originals offline without trying unavailable alternates", async () => {
    saved.set(absolute(mp3("w3")), new Response());
    online = false;
    const library = await open();
    const { played, output } = speaker();
    const voice = createRecordedVoice(library, output);
    for (let i = 0; i < 3; i++) expect(await voice.speak(foul(library), never())).toBe(true);
    expect(played.mock.calls.flat()).toEqual(Array(3).fill(mp3("w3")));
    expect(fetched).toEqual([library.starterList, library.list, mp3("w3")]);
    voice.dispose();
  });

  it.each(["missing", "stuck", "corrupt"])(
    "falls back to the original within the call deadline if a take is %s",
    async (problem) => {
      vi.useFakeTimers();
      const library = await open();
      const { played, output } = speaker();
      const node = output();
      const voice = createRecordedVoice(library, () => node);
      const line = { ...foul(library), within: 400 };
      await voice.speak(line, never());
      if (problem === "missing") missing.add(mp3("walt2"));
      else if (problem === "stuck") stuck.add(mp3("walt2"));
      else vi.spyOn(node.context, "decodeAudioData").mockRejectedValueOnce(new Error("bad audio"));
      const second = voice.speak(line, never());
      await vi.advanceTimersByTimeAsync(400);
      expect(await second).toBe(true);
      expect(fetched).toContain(mp3("walt2"));
      expect(played.mock.calls.flat()).toEqual([mp3("w3"), mp3("w3")]);
      voice.dispose();
    },
  );

  it("never starts a cancelled alternate, or plays only part of a sentence", async () => {
    const library = await open();
    const { played, output } = speaker();
    const voice = createRecordedVoice(library, output);
    await voice.speak(foul(library), never());
    const cancel = new AbortController();
    const result = voice.speak(foul(library), cancel.signal);
    cancel.abort();
    expect(await result).toBe(false);
    const words = "Foul ball. One out.";
    const joined = said(words, library.find("play_by_play", words));
    expect(await voice.speak(joined, never())).toBe(true);
    expect(played.mock.calls.flat()).toEqual(["w3", "walt2", "w7"].map(mp3));
    voice.dispose();
  });
});

describe("a broadcast spoken from recordings", () => {
  it("never chooses a line that was not recorded, for either announcer", async () => {
    const library = await open();
    const initial = makeNamedMatchup(4);
    const beats = narrate(handInnings(initial), initial, { library });
    const lines = beats.flatMap((b) => b.lines);
    expect(lines.length).toBeGreaterThan(100);
    // Only a ruling that has to be heard goes out without one, and is marked: here, a throw to first.
    const unheard = lines.filter((l) => !l.clips?.length);
    expect(unheard.filter((l) => !l.unrecorded)).toEqual([]);
    expect(new Set(unheard.map((l) => l.text))).toEqual(new Set(["Back in time."]));
    expect(new Set(lines.map((l) => l.speaker)).size).toBe(2);
  });

  it("still names the players where this style has no recordings", async () => {
    const library = await open();
    const initial = makeNamedMatchup(4);
    const beats = narrate(handInnings(initial), initial, { library, style: "radio" });
    const lines = beats.flatMap((b) => b.lines);
    expect(lines.length).toBeGreaterThan(100);
    expect(lines.every((l) => !l.clips)).toBe(true);
  });

  it("fetches nothing while the announcers are off, and starts when they are turned on", async () => {
    const recordings = forOneGame(createClipLibrary(HERE));
    const engine = createVoiceEngine({ output: speaker().output, recordings });
    engine.setVolume(0);
    await engine.whenReady(never());
    await engine.prepare(said("Foul ball.", [`${HERE}w3.mp3`]), never());
    expect(fetched).toEqual([]);
    engine.setVolume(0.8);
    await recordings.ready();
    expect(fetched).toEqual([`${HERE}starter.json`, `${HERE}manifest.json`]);
    engine.dispose();
  });

  it("works offline after one game, without the device's voice", async () => {
    vi.useFakeTimers();
    const recordings = forOneGame(await open());
    const { played, output } = speaker();
    const engine = createVoiceEngine({ output, recordings });
    saved.set(absolute(`${HERE}replaced.mp3`), new Response());
    const lost = `${HERE}w5.mp3`;
    missing.add(lost);
    for (let i = 0; i < 12; i++) {
      const line = said("Foul ball.", recordings.find("play_by_play", "Foul ball."));
      expect(await engine.speak(line, never())).toBe(true);
    }
    expect(played).toHaveBeenCalledTimes(12);
    expect(saved.size).toBe(1);
    await vi.advanceTimersByTimeAsync(120_000);
    const everything = [...recordings.all(), recordings.starterList, recordings.list]
      .filter((url) => url !== lost)
      .map(absolute);
    expect([...saved.keys()].sort()).toEqual(everything.sort());

    online = false;
    const later = await open();
    expect(later.covers("television")).toBe(true);
    expect(says(later, "Just misses. One and two.")).toBe(true);
    engine.dispose();
  });

  it("saves nothing on its own for a game that never asked for the set", async () => {
    vi.useFakeTimers();
    const recordings = await open();
    const voice = createRecordedVoice(recordings, speaker().output, { keep: false });
    for (let i = 0; i < 12; i++) {
      const line = said("Foul ball.", recordings.find("play_by_play", "Foul ball."));
      expect(await voice.speak(line, never())).toBe(true);
    }
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetched.filter((url) => url.endsWith(".mp3"))).toHaveLength(1);
    voice.dispose();
  });

  it("does not forget a name that was said while it was saving", async () => {
    vi.useFakeTimers();
    const recordings = forOneGame(await open());
    const engine = createVoiceEngine({ output: speaker().output, recordings });
    const say = (text: string) =>
      engine.speak(said(text, recordings.find("play_by_play", text)), never());
    for (let i = 0; i < 12; i++) await say("Foul ball.");
    await vi.advanceTimersByTimeAsync(500);
    await say("Here's Nash.");
    await vi.advanceTimersByTimeAsync(120_000);
    await say("Foul ball.");
    await vi.advanceTimersByTimeAsync(5000);
    expect(saved.has(absolute(`${HERE}nash.mp3`))).toBe(true);
    engine.dispose();
  });

  it("skips a line that cannot be fetched and offers only what the device has", async () => {
    const recordings = forOneGame(await open());
    recordings
      .all()
      .filter((url) => !url.endsWith("/w0.mp3"))
      .forEach((url) => saved.set(absolute(url), new Response()));
    const engine = createVoiceEngine({ output: speaker().output, recordings });
    online = false;
    const lost = said("Oh and one.", recordings.find("play_by_play", "Oh and one."));
    expect(await engine.speak(lost, never())).toBe(false);
    await vi.waitFor(() => expect(says(recordings, "Foul ball.")).toBe(true));
    expect(says(recordings, "Oh and one.")).toBe(false);
    window.dispatchEvent(new Event("online"));
    expect(says(recordings, "Oh and one.")).toBe(true);
    engine.dispose();
  });

  it("loses one line, not the announcers, when a single file is missing", async () => {
    const recordings = forOneGame(await open());
    missing.add(`${HERE}w0.mp3`);
    const engine = createVoiceEngine({ output: speaker().output, recordings });
    const lost = said("Oh and one.", recordings.find("play_by_play", "Oh and one."));
    expect(await engine.speak(lost, never())).toBe(false);
    expect(says(recordings, "Oh and one.")).toBe(false);
    expect(says(recordings, "Foul ball.")).toBe(true);
    engine.dispose();
  });

  it("drops a call that would come too late, and never says half of one", async () => {
    vi.useFakeTimers();
    const recordings = forOneGame(await open());
    stuck.add(`${HERE}w1.mp3`);
    const { played, output } = speaker();
    const engine = createVoiceEngine({ output, recordings });
    const text = "Just misses. One and two.";
    const result = engine.speak(said(text, recordings.find("play_by_play", text)), never());
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toBe(false);
    expect(played).not.toHaveBeenCalled();
    engine.dispose();
  });

  it("saves nothing more once the announcers are turned off, and carries on later", async () => {
    vi.useFakeTimers();
    const recordings = forOneGame(await open());
    const engine = createVoiceEngine({ output: speaker().output, recordings });
    const line = said("Foul ball.", recordings.find("play_by_play", "Foul ball."));
    for (let i = 0; i < 12; i++) await engine.speak(line, never());
    await vi.advanceTimersByTimeAsync(5000);
    engine.setVolume(0);
    await vi.advanceTimersByTimeAsync(1000);
    const before = saved.size;
    expect(before).toBeGreaterThan(5);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(saved.size).toBe(before);
    engine.setVolume(1);
    await engine.speak(line, never());
    await vi.advanceTimersByTimeAsync(120_000);
    expect(saved.size).toBe(recordings.all().length + 2);
    engine.dispose();
  });

  it("declines recorded commentary when hardly anything is on the device", async () => {
    online = false;
    const library = await open();
    expect(library.covers("television")).toBe(false);
  });

  it("never hands the game to another voice when the connection drops half way", async () => {
    const library = await open();
    const initial = makeNamedMatchup(4);
    const events = handInnings(initial);
    const writer = createCommentaryWriter(undefined, library);
    writer.reset(initial);
    const write = (event: (typeof events)[number]) =>
      writer.write({
        beat: "result",
        event,
        presented: event.after,
        available: 6,
        style: "television",
        significance: 0,
      });
    const before = events.slice(0, 80).flatMap(write);
    expect(before.length).toBeGreaterThan(5);
    online = false;
    library
      .all()
      .slice(1, 100)
      .forEach((url) => saved.set(absolute(url), new Response()));
    await library.lost(library.all()[0], false);
    expect(library.covers("television")).toBe(false);
    const later = events.slice(80).flatMap(write);
    expect(later.length).toBeGreaterThan(5);
    expect([...before, ...later].filter((l) => !l.clips && !l.unrecorded)).toEqual([]);
  });

  it("keeps talking in a floating window, when the page itself is hidden", async () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const recordings = forOneGame(await open());
    const { played, output } = speaker();
    const onKindChange = vi.fn();
    const engine = createVoiceEngine({ output, recordings, onKindChange });
    document.dispatchEvent(new Event("visibilitychange"));
    const line = said("Foul ball.", recordings.find("play_by_play", "Foul ball."));
    expect(await engine.speak(line, never())).toBe(true);
    expect(played).toHaveBeenCalledOnce();
    expect(onKindChange.mock.calls).toEqual([["recorded", ""]]);
    engine.dispose();
  });

  it("does not give up a line because the connection failed once", async () => {
    const recordings = forOneGame(await open());
    stuck.add(`${HERE}w0.mp3`);
    await recordings.lost(`${HERE}w0.mp3`, false);
    expect(says(recordings, "Oh and one.")).toBe(true);
  });

  it("stays quiet, not in another voice, for a line written before the recordings came", async () => {
    const recordings = forOneGame(createClipLibrary(HERE));
    const { played, output } = speaker();
    const onKindChange = vi.fn();
    const engine = createVoiceEngine({ output, recordings, onKindChange });
    engine.setVolume(0);
    recordings.covers("television");
    engine.setVolume(1);
    expect(await engine.speak(said("Foul ball."), never())).toBe(false);
    await recordings.ready();
    expect(await engine.speak(said("Foul ball."), never())).toBe(false);
    expect(recordings.covers("television")).toBe(true);
    const line = said("Foul ball.", recordings.find("play_by_play", "Foul ball."));
    expect(await engine.speak(line, never())).toBe(true);
    expect(played).toHaveBeenCalledOnce();
    expect(onKindChange.mock.calls).toEqual([["recorded", ""]]);
    engine.dispose();
  });

  it("says that recordings will speak before the first line of a continued game", async () => {
    const recordings = forOneGame(createClipLibrary(HERE));
    const onKindChange = vi.fn();
    const engine = createVoiceEngine({ output: speaker().output, recordings, onKindChange });
    engine.setVolume(0);
    await recordings.ready();
    expect(engine.kind).not.toBe("recorded");
    engine.setVolume(1);
    await vi.waitFor(() => expect(engine.kind).toBe("recorded"));
    const line = said("Foul ball.", recordings.find("play_by_play", "Foul ball."));
    expect(await engine.speak(line, never())).toBe(true);
    expect(onKindChange.mock.calls).toEqual([["recorded", ""]]);
    engine.dispose();
  });

  const withRecordings = (recordings: GameRecordings) => {
    const onKindChange = vi.fn();
    const engine = createVoiceEngine({ output: speaker().output, recordings, onKindChange });
    return { engine, onKindChange };
  };

  it("goes quiet if the game can no longer use recordings", async () => {
    const recordings = forOneGame(await open());
    const { engine, onKindChange } = withRecordings(recordings);
    engine.setVolume(1);
    await vi.waitFor(() => expect(engine.kind).toBe("recorded"));
    recordings.settleForAnother();
    void engine.speak(said("Foul ball."), never());
    expect(engine.kind).toBe("silent");
    expect(onKindChange.mock.calls).toEqual([
      ["recorded", ""],
      ["silent", ""],
    ]);
    engine.dispose();
  });

  it.each(["muted", "over"])("promises nothing once the game is %s", async (how) => {
    const { engine, onKindChange } = withRecordings(forOneGame(await open()));
    engine.setVolume(1);
    if (how === "muted") engine.setVolume(0);
    else engine.dispose();
    await new Promise((resolve) => setTimeout(resolve));
    expect(onKindChange).not.toHaveBeenCalled();
    if (how === "muted") engine.dispose();
  });

  it("hears of recordings that came at the second try", async () => {
    const library = createClipLibrary(HERE);
    const recordings = forOneGame(library);
    let known = false;
    recordings.covers = () => known;
    const { engine } = withRecordings(recordings);
    engine.setVolume(1);
    await new Promise((resolve) => setTimeout(resolve));
    expect(engine.kind).toBe("silent");
    known = true;
    await engine.whenReady(never());
    expect(engine.kind).toBe("recorded");
    engine.dispose();
  });

  it("does not promise recordings to a game that has another voice", async () => {
    const recordings = forOneGame(await open());
    recordings.settleForAnother();
    const onKindChange = vi.fn();
    const engine = createVoiceEngine({ output: speaker().output, recordings, onKindChange });
    engine.setVolume(1);
    await recordings.ready();
    await new Promise((resolve) => setTimeout(resolve));
    expect(onKindChange).not.toHaveBeenCalled();
    expect(engine.kind).not.toBe("recorded");
    engine.dispose();
  });

  it("can use recordings again after a silent offline start", async () => {
    online = false;
    const recordings = forOneGame(await open());
    const engine = createVoiceEngine({ output: speaker().output, recordings });
    expect(recordings.covers("television")).toBe(false);
    void engine.speak(said("Foul ball."), never());
    online = true;
    expect(engine.kind).toBe("silent");
    window.dispatchEvent(new Event("online"));
    expect(recordings.covers("television")).toBe(true);
    engine.dispose();
  });

  it("does not load the studio voices for a game that is recorded", async () => {
    const recordings = forOneGame(await open());
    const pack = { getState: () => ({ status: "ready", bytes: 1 }), files: vi.fn(() => []) };
    const engine = createVoiceEngine({
      output: speaker().output,
      recordings,
      pack: pack as unknown as VoicePack,
    });
    const line = said("Foul ball.", recordings.find("play_by_play", "Foul ball."));
    await engine.prepare(line, never());
    await engine.speak(line, never());
    expect(pack.files).not.toHaveBeenCalled();
    engine.dispose();
  });
});
