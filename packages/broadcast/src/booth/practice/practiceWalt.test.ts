import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ClipLibrary } from "../recorded/library";
import { createPracticeWalt } from "./index";

const speak = vi.hoisted(() => vi.fn());
const setVolume = vi.hoisted(() => vi.fn());
vi.mock("../recorded/engine", () => ({
  createRecordedVoice: () => ({ speak, setVolume, setPaused: vi.fn(), dispose: vi.fn() }),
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
    createPracticeWalt({ seed: 1, output: () => null, library }).welcomeBack();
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
