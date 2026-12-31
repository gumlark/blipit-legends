import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ClipLibrary } from "../recorded/library";
import { PRACTICE } from "../writer/phrases/practice";
import { createPracticeWalt } from "./index";

const speak = vi.hoisted(() => vi.fn());
const setVolume = vi.hoisted(() => vi.fn());
const prepare = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("../recorded/engine", () => ({
  createRecordedVoice: () => ({ speak, prepare, setVolume, setPaused: vi.fn(), dispose: vi.fn() }),
}));

const library = {
  ready: () => Promise.resolve(),
  all: () => ["a.mp3"],
  // Offline, with fewer lines on the device than a whole game needs.
  covers: () => false,
  find: (_: string, text: string) => [`${text}.mp3`],
} as unknown as ClipLibrary;
const sound = (state: AudioContextState) => () => ({ context: { state } }) as unknown as AudioNode;
const LONG_ONE = { came: "homer", feet: 470 } as const;
/** The only thing anybody recorded. */
const ONE: Record<string, string[]> = { "That one should have packed a bag.": ["a.mp3"] };
const NEW = { isBack: false, isLate: () => false };
const settle = () => vi.waitFor(() => Promise.resolve());

describe("createPracticeWalt", () => {
  beforeEach(() => void speak.mockResolvedValue(true));
  afterEach(() => void vi.clearAllMocks());

  it("speaks from the recordings of what he says", async () => {
    createPracticeWalt({ seed: 1, output: sound("running"), library }).swung(LONG_ONE);
    await vi.waitFor(() => expect(speak).toHaveBeenCalledOnce());
    const [line] = speak.mock.calls[0]!;
    expect(line).toMatchObject({ speaker: "play_by_play", clips: [`${line.text}.mp3`] });
  });

  it("is silent when turned off, and until sound is allowed", async () => {
    const off = createPracticeWalt({ seed: 1, output: sound("running"), library });
    off.setOn(false);
    off.swung(LONG_ONE);
    createPracticeWalt({ seed: 1, output: sound("suspended"), library }).swung(LONG_ONE);
    createPracticeWalt({ seed: 1, output: () => null, library }).welcome(NEW);
    await settle();
    expect(speak).not.toHaveBeenCalled();
    expect(setVolume).toHaveBeenCalledWith(0);
  });

  it("does not talk over himself or after practice is over", async () => {
    let finish = () => {};
    speak.mockReturnValueOnce(new Promise<boolean>((done) => (finish = () => done(true))));
    const walt = createPracticeWalt({ seed: 1, output: sound("running"), library });
    walt.swung(LONG_ONE);
    await vi.waitFor(() => expect(speak).toHaveBeenCalledOnce());
    walt.swung(LONG_ONE);
    await settle();
    expect(speak).toHaveBeenCalledOnce();
    finish();
    await settle();
    walt.swung(LONG_ONE);
    await vi.waitFor(() => expect(speak).toHaveBeenCalledTimes(2));
    walt.dispose();
    walt.swung(LONG_ONE);
    await settle();
    expect(speak).toHaveBeenCalledTimes(2);
  });

  it("tries words again that did not come in time, and never starts them late", async () => {
    speak.mockResolvedValue(false);
    const one = { ...library, find: (_: string, text: string) => ONE[text] ?? null };
    const walt = createPracticeWalt({ seed: 1, output: sound("running"), library: one });
    walt.swung(LONG_ONE);
    await vi.waitFor(() => expect(speak).toHaveBeenCalledOnce());
    expect(speak.mock.calls[0]![0].within).toBeLessThan(2000);
    await settle();
    walt.swung(LONG_ONE);
    await vi.waitFor(() => expect(speak).toHaveBeenCalledTimes(2));
    expect(speak.mock.calls[1]![0].text).toBe(speak.mock.calls[0]![0].text);
  });

  it("has the first pitch wait until he has said hello, and no longer", async () => {
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    let fetched = () => {};
    prepare.mockReturnValueOnce(new Promise((done) => (fetched = done)));
    let finish = () => {};
    speak.mockReturnValueOnce(new Promise<boolean>((done) => (finish = () => done(true))));
    const walt = createPracticeWalt({ seed: 1, output: sound("running"), library });
    expect(walt.welcomesFor()).toBe(0);
    walt.welcome(NEW);
    expect(walt.welcomesFor()).toBeGreaterThan(4);
    await settle();
    // Files may take long to come, as long as the picture does too.
    clock = 9000;
    fetched();
    await vi.waitFor(() => expect(speak).toHaveBeenCalledOnce());
    expect(PRACTICE.hello).toContain(speak.mock.calls[0]![0].text);
    const left = walt.welcomesFor();
    clock += 2000;
    expect(walt.welcomesFor()).toBeCloseTo(left - 2);
    // His voice stands still in a pause, and so does what is left of it.
    walt.setPaused(true);
    clock += 20_000;
    expect(walt.welcomesFor()).toBeCloseTo(left - 2);
    walt.setPaused(false);
    expect(walt.welcomesFor()).toBeCloseTo(left - 2);
    finish();
    await vi.waitFor(() => expect(walt.welcomesFor()).toBe(0));
    vi.restoreAllMocks();
  });

  it("keeps quiet when the welcome comes too late, or was never recorded", async () => {
    const onTold = vi.fn();
    const options = { seed: 1, output: sound("running"), onTold };
    const walt = createPracticeWalt({ ...options, library });
    walt.welcome({ isBack: true, isLate: () => true });
    await vi.waitFor(() => expect(onTold).toHaveBeenCalledExactlyOnceWith("failed"));
    expect(walt.welcomesFor()).toBe(0);
    const none = createPracticeWalt({ ...options, library: { ...library, find: () => null } });
    none.welcome(NEW);
    await vi.waitFor(() => expect(none.welcomesFor()).toBe(0));
    expect(onTold).toHaveBeenCalledOnce();
    expect(speak).not.toHaveBeenCalled();
  });

  it("fetches the words for the next great hits before there is one", async () => {
    const walt = createPracticeWalt({ seed: 1, output: sound("running"), library });
    walt.swung({ came: "other" });
    await vi.waitFor(() => expect(prepare).toHaveBeenCalled());
    const fetched = (prepare.mock.calls as unknown as [{ text: string }][]).map(
      ([line]) => line.text,
    );
    walt.swung(LONG_ONE);
    await vi.waitFor(() => expect(speak).toHaveBeenCalledOnce());
    expect(fetched).toContain(speak.mock.calls[0]![0].text);
  });

  describe("captions", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    const texts = (onLine: ReturnType<typeof vi.fn>) =>
      onLine.mock.calls.map(([line]) => line?.text ?? null);

    it("shows the words for as long as he says them", async () => {
      const onLine = vi.fn();
      let finish = () => {};
      speak.mockReturnValueOnce(new Promise<boolean>((done) => (finish = () => done(true))));
      const walt = createPracticeWalt({ seed: 1, output: sound("running"), library, onLine });
      walt.setCaptions(true);
      walt.swung(LONG_ONE);
      await vi.advanceTimersByTimeAsync(20_000);
      const { text } = speak.mock.calls[0]![0];
      expect(texts(onLine)).toEqual([text]);
      finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(texts(onLine)).toEqual([text, null]);
    });

    it.each([
      ["he is turned off", { state: "running", on: false, list: ["a.mp3"] }],
      ["the browser holds the sound back", { state: "suspended", on: true, list: ["a.mp3"] }],
      ["there are no recordings", { state: "running", on: true, list: [] }],
    ] as const)("go on when %s, and stand still in a pause", async (_, { state, on, list }) => {
      const onLine = vi.fn();
      const find = () => (list.length ? ["a.mp3"] : null);
      const ready = vi.fn(() => Promise.resolve());
      const kept = { ...library, ready, find, all: () => list } as unknown as ClipLibrary;
      const walt = createPracticeWalt({ seed: 1, output: sound(state), library: kept, onLine });
      walt.setCaptions(true);
      ready.mockClear();
      walt.setOn(on);
      walt.swung(LONG_ONE);
      await vi.advanceTimersByTimeAsync(500);
      expect(texts(onLine)).toEqual([expect.any(String)]);
      walt.setPaused(true);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(onLine).toHaveBeenCalledOnce();
      walt.setPaused(false);
      await vi.advanceTimersByTimeAsync(6000);
      expect(texts(onLine)).toEqual([expect.any(String), null]);
      expect(speak).not.toHaveBeenCalled();
      if (!on) expect(ready).not.toHaveBeenCalled();
      // Without captions there is nothing to do.
      walt.setCaptions(false);
      walt.swung(LONG_ONE);
      await vi.advanceTimersByTimeAsync(6000);
      expect(onLine).toHaveBeenCalledTimes(2);
    });

    it("leave the words up when his voice fails, and count them as said", async () => {
      const onLine = vi.fn();
      speak.mockResolvedValue(false);
      const walt = createPracticeWalt({ seed: 1, output: sound("running"), library, onLine });
      walt.setCaptions(true);
      walt.swung(LONG_ONE);
      await vi.advanceTimersByTimeAsync(500);
      expect(texts(onLine)).toEqual([expect.any(String)]);
      await vi.advanceTimersByTimeAsync(6000);
      walt.swung(LONG_ONE);
      await vi.advanceTimersByTimeAsync(6000);
      const [first, , second] = texts(onLine);
      expect(second).not.toBe(first);
    });

    it("stay for the rest of the line when he is muted in a pause", async () => {
      const onLine = vi.fn();
      let cut = () => {};
      speak.mockReturnValueOnce(new Promise<boolean>((done) => (cut = () => done(false))));
      const walt = createPracticeWalt({ seed: 1, output: sound("running"), library, onLine });
      walt.setCaptions(true);
      walt.swung(LONG_ONE);
      await vi.advanceTimersByTimeAsync(500);
      walt.setPaused(true);
      await vi.advanceTimersByTimeAsync(20_000);
      walt.setOn(false);
      cut();
      walt.setPaused(false);
      await vi.advanceTimersByTimeAsync(500);
      expect(onLine).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(6000);
      expect(onLine).toHaveBeenLastCalledWith(null);
    });

    it.each([
      ["the list takes too long", { ready: () => new Promise<void>(() => {}), all: () => [] }],
      ["offline none of his lines is on the device", { find: () => null }],
    ])("are there when %s", async (_, patch) => {
      const onLine = vi.fn();
      const poor = { ...library, find: () => null, ...patch } as unknown as ClipLibrary;
      const options = { seed: 1, output: sound("running"), library: poor, onLine };
      const walt = createPracticeWalt(options);
      walt.setCaptions(true);
      walt.swung(LONG_ONE);
      await vi.advanceTimersByTimeAsync(1000);
      expect(texts(onLine)).toEqual([expect.any(String)]);
      const greets = createPracticeWalt(options);
      greets.setCaptions(true);
      greets.welcome(NEW);
      await vi.advanceTimersByTimeAsync(3000);
      expect(PRACTICE.hello).toContain(texts(onLine).at(-1));
      expect(speak).not.toHaveBeenCalled();
    });

    it("greet in time when the recording itself takes long to come", async () => {
      const onLine = vi.fn();
      prepare.mockReturnValueOnce(new Promise(() => {}));
      speak.mockResolvedValue(false);
      const walt = createPracticeWalt({ seed: 1, output: sound("running"), library, onLine });
      walt.setCaptions(true);
      walt.welcome(NEW);
      await vi.advanceTimersByTimeAsync(1900);
      expect(onLine).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(PRACTICE.hello).toContain(texts(onLine)[0]);
    });

    it("wait with the welcome for the end of a pause, so that it is heard too", async () => {
      let state = "suspended";
      const output = () => ({ context: { state } }) as unknown as AudioNode;
      const walt = createPracticeWalt({ seed: 1, output, library });
      walt.setCaptions(true);
      walt.setPaused(true);
      walt.welcome(NEW);
      await vi.advanceTimersByTimeAsync(10_000);
      walt.setPaused(false);
      await vi.advanceTimersByTimeAsync(200);
      state = "running";
      await vi.advanceTimersByTimeAsync(200);
      expect(speak).toHaveBeenCalledOnce();
    });

    it("greet whoever plays without sound, and the first pitch waits as long", async () => {
      const onLine = vi.fn();
      const walt = createPracticeWalt({ seed: 1, output: () => null, library, onLine });
      walt.setCaptions(true);
      walt.setOn(false);
      walt.welcome(NEW);
      await vi.advanceTimersByTimeAsync(100);
      expect(PRACTICE.hello).toContain(texts(onLine)[0]);
      expect(walt.welcomesFor()).toBeGreaterThan(2);
      await vi.advanceTimersByTimeAsync(8000);
      expect(texts(onLine).at(-1)).toBeNull();
      expect(walt.welcomesFor()).toBe(0);
    });
  });

  it("fetches the list of recordings ahead, and is silent when it comes too late", async () => {
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    let come = () => {};
    const ready = vi.fn(() => new Promise<void>((done) => (come = done)));
    const slow = { ...library, ready };
    const onTold = vi.fn();
    const output = sound("running");
    const walt = createPracticeWalt({ seed: 1, output, library: slow, onTold });
    walt.setOn(true);
    expect(ready).toHaveBeenCalledOnce();
    walt.swung(LONG_ONE);
    clock = 1600;
    come();
    await vi.waitFor(() => expect(onTold).toHaveBeenCalledExactlyOnceWith("failed"));
    expect(speak).not.toHaveBeenCalled();
    walt.swung(LONG_ONE);
    clock = 2600;
    come();
    await vi.waitFor(() => expect(speak).toHaveBeenCalledOnce());
    expect(speak.mock.calls[0]![0].within).toBeCloseTo(500);
    vi.restoreAllMocks();
  });

  it("tells the usage reports whether he was heard, failed or was turned off", async () => {
    const onTold = vi.fn();
    const told = () => onTold.mock.calls.flat();
    const options = { seed: 1, output: sound("running"), onTold };
    const walt = createPracticeWalt({ ...options, library });
    walt.swung(LONG_ONE);
    await vi.waitFor(() => expect(told()).toEqual(["heard"]));
    speak.mockResolvedValue(false);
    walt.swung(LONG_ONE);
    await vi.waitFor(() => expect(told()).toEqual(["heard", "failed"]));
    walt.setOn(false);
    walt.swung(LONG_ONE);
    expect(told()).toEqual(["heard", "failed", "muted"]);
    onTold.mockClear();
    // Without the list there is nothing to pick from.
    const none = { ...library, all: () => [], find: () => null };
    createPracticeWalt({ ...options, library: none }).swung(LONG_ONE);
    await vi.waitFor(() => expect(told()).toEqual(["failed"]));
    // Not every swing needs words, and leaving in the middle of them is no failure.
    onTold.mockClear();
    const one = { ...library, find: () => null };
    createPracticeWalt({ ...options, library: one }).swung(LONG_ONE);
    for (const stop of ["leave", "mute"]) {
      speak.mockClear();
      let end = () => {};
      speak.mockReturnValueOnce(new Promise<boolean>((done) => (end = () => done(false))));
      const cut = createPracticeWalt({ ...options, library });
      cut.swung(LONG_ONE);
      await vi.waitFor(() => expect(speak).toHaveBeenCalledOnce());
      if (stop === "leave") cut.dispose();
      else cut.setOn(false);
      end();
    }
    await new Promise((done) => setTimeout(done, 5));
    expect(told()).toEqual([]);
  });
});
