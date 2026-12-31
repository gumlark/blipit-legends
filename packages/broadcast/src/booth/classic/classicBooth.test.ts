import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RecordedVoice } from "../recorded/engine";
import { handPitch } from "../testing/hand.testHelper";
import { makeNamedMatchup } from "../testing/transcript";
import type { BoothLine } from "../types";
import { createHistory } from "../writer/banter/history";
import { createCommentaryWriter } from "../writer/index";
import { createClassicBooth } from "./classicBooth";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const LINE_MS = 1000;
const session = (state: State): PlayEvent => ({
  kind: "session",
  seq: 0,
  inning: 1,
  battingTeam: 0,
  before: state,
  after: state,
});

const setUpBooth = () => {
  const heard: BoothLine[] = [];
  const cutOff: string[] = [];
  let talking = false;
  let audible = true;
  const voice: RecordedVoice = {
    has: () => true,
    prepare: async () => undefined,
    speak: (line, signal) =>
      new Promise((resolve) => {
        heard.push(line);
        const timer = setTimeout(() => resolve(true), LINE_MS);
        signal.addEventListener("abort", () => {
          clearTimeout(timer);
          cutOff.push(line.text);
          resolve(false);
        });
      }),
    warm: async () => undefined,
    setPaused: vi.fn(),
    setVolume: vi.fn(),
    dispose: vi.fn(),
  };
  const booth = createClassicBooth({
    writer: createCommentaryWriter(createHistory()),
    voice,
    audible: () => audible,
    onTalking: (now) => (talking = now),
  });
  return {
    booth,
    heard,
    cutOff,
    isTalking: () => talking,
    setTalking: (now: boolean) => (talking = now),
    setAudible: (now: boolean) => (audible = now),
  };
};

const initial = makeNamedMatchup(4);
/** Two pitches written by hand, and a new pitcher. */
const pitches = [handPitch(initial, { seq: 1 }), handPitch(initial, { seq: 2 })];
const change = {
  kind: "pitching_change",
  seq: 3,
  inning: 1,
  battingTeam: 0,
  before: initial,
  after: initial,
  team: 1,
  inId: initial.rosterPitchers[1][1]!,
  outId: initial.rosterPitchers[1][0]!,
} satisfies PlayEvent;

describe("the recorded announcers in Classic", () => {
  it("holds the next pitch until the last word, and not a moment when sound is blocked", async () => {
    const { booth, heard, isTalking, setAudible } = setUpBooth();
    booth.open(session(initial), "full");
    expect(isTalking()).toBe(true);
    await vi.advanceTimersByTimeAsync(heard.length * LINE_MS + 10_000);
    expect(isTalking()).toBe(false);
    setAudible(false);
    heard.length = 0;
    booth.call([pitches[0]!], "full");
    expect(isTalking()).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(heard).toEqual([]);
  });

  it("cuts in with the next pitch, and lets news from the dugout wait its turn", async () => {
    const { booth, heard, cutOff, isTalking } = setUpBooth();
    booth.call([pitches[0]], "full");
    await vi.advanceTimersByTimeAsync(100);
    booth.call([change], "full");
    await vi.advanceTimersByTimeAsync(100);
    expect(heard).toHaveLength(1);
    expect(cutOff).toEqual([]);
    booth.call([pitches[1]], "full");
    expect(cutOff).toEqual([heard[0].text]);
    await vi.advanceTimersByTimeAsync(20_000);
    // The pitch took the floor from everything that was waiting.
    expect(heard.some(({ text }) => /pitcher|bullpen|mound/i.test(text))).toBe(false);
    expect(isTalking()).toBe(false);
    booth.call([change], "full");
    booth.hush();
    expect(isTalking()).toBe(false);
  });

  it("says nothing new while the game is paused", async () => {
    const { booth, heard, isTalking } = setUpBooth();
    booth.setPaused(true);
    booth.call([pitches[0]!], "full");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(heard).toEqual([]);
    expect(isTalking()).toBe(true);
    booth.setPaused(false);
    await vi.advanceTimersByTimeAsync(5_000);
    // Then it says what it would have said without the pause.
    const unpaused = setUpBooth();
    unpaused.booth.call([pitches[0]!], "full");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(heard[0]?.speaker).toBe("play_by_play");
    expect(heard).toEqual(unpaused.heard);
    expect(isTalking()).toBe(false);
    booth.dispose();
    unpaused.booth.dispose();
  });

  it("has nothing more to say, and no say in who waits, once it is gone", async () => {
    const { booth, heard, isTalking, setTalking } = setUpBooth();
    booth.call([pitches[0]!], "full");
    booth.dispose();
    // The next booth begins.
    setTalking(true);
    booth.call([pitches[1]!], "full");
    booth.hush();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(heard).toEqual([]);
    expect(isTalking()).toBe(true);
  });
});
