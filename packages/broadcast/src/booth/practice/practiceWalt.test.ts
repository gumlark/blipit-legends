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
});
