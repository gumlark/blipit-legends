import type { Cue, Touch } from "@blipit/scene3d/timeline/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { FakeAudioContext, type FakeNode } from "../fakeAudio.testHelper";
import type { Sounding } from "../sounding";
import type { Stage } from "../stage";
import { createFieldPlayer } from "./fieldPlayer";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const setUp = () => {
  const ctx = new FakeAudioContext();
  const made = vi.spyOn(ctx, "createBuffer");
  const heard: unknown[] = [];
  const sounding = {
    start: (source: FakeNode) => {
      heard.push(source.buffer);
      return ctx.createGain();
    },
  } as unknown as Sounding;
  const stage = { place: () => ({ node: ctx.destination, seconds: 0 }) } as unknown as Stage;
  const player = createFieldPlayer(ctx as unknown as BaseAudioContext, stage, sounding);
  made.mockClear();
  return { player, made, heard };
};
const cue = (t: number, sound: "bat_foul" | "grass" | "bat_solid", touch: Touch): Cue => ({
  ...{ t, kind: "sound", sound, at: [0, 1, 0], gain: 1, touch },
});
const JAMMED = { speed: 40, slip: 10, off: -0.2, out: 30 };
const PLAY = [cue(1, "bat_foul", JAMMED), cue(2, "grass", { speed: 1, slip: 0 })];
const play = ({ player }: ReturnType<typeof setUp>, cues: readonly Cue[]) => {
  for (const c of cues)
    if (c.kind === "sound") player.play(c.sound, c.at, c.gain, undefined, c.touch);
};

it("makes the sounds of a play ahead, one by one, and none when they are heard", () => {
  const set = setUp();
  set.player.prepare(PLAY);
  expect(set.made).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(set.made).toHaveBeenCalledOnce();
  vi.runAllTimers();
  expect(set.made).toHaveBeenCalledTimes(2);
  play(set, PLAY);
  expect(set.made).toHaveBeenCalledTimes(2);
  // The same play again: a rare blow sounds the same sooner than late.
  play(set, PLAY);
  expect(set.made).toHaveBeenCalledTimes(2);
});

it("only makes what is still to come, and stops for a newer play and at the end", () => {
  const set = setUp();
  set.player.prepare(PLAY, 1.5);
  vi.runAllTimers();
  expect(set.made).toHaveBeenCalledOnce();
  set.player.prepare(PLAY);
  set.player.prepare([]);
  set.player.prepare(PLAY);
  set.player.dispose();
  vi.runAllTimers();
  expect(set.made).toHaveBeenCalledOnce();
});

it("has the full crack ready for any ball that is squared up", () => {
  const set = setUp();
  const square = { speed: 70, slip: 5, off: 0, out: 45 };
  play(set, [cue(1, "bat_solid", square), cue(2, "bat_foul", square)]);
  expect(set.made).not.toHaveBeenCalled();
  expect(set.heard[0]).toBe(set.heard[1]);
});
