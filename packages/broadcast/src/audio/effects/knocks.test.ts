import { expect, it, vi } from "vitest";

import type { ClipLibrary } from "../clips";
import type { Sounding } from "../sounding";
import type { Stage } from "../stage";
import { createKnockPlayer, type Knock } from "./knocks";

const RATE = 1000;
/** The first knock comes after 40 ms of the silence that some browsers leave there. */
const recording = {
  sampleRate: RATE,
  getChannelData: () => Float32Array.from({ length: 200 }, (_, i) => (i < 40 ? 0.001 : -0.5)),
};
const setUp = (clip: unknown) => {
  const start = vi.fn<Sounding["start"]>();
  const ctx = {
    currentTime: 2,
    createBufferSource: () => ({ buffer: null, playbackRate: { value: 1 } }),
  } as unknown as BaseAudioContext;
  const stage = { place: () => ({ node: "there", seconds: 0.05 }) } as unknown as Stage;
  const clips = { get: () => clip } as unknown as ClipLibrary;
  const play = createKnockPlayer(ctx, clips, stage, { start } as unknown as Sounding);
  const heard = () =>
    start.mock.calls.map(([source, { part }]) => ({ ...part!, rate: source.playbackRate.value }));
  return { play, start, heard };
};

it("plays another real knock every time, each kind from its own part of the recording", () => {
  const { play, heard, start } = setUp(recording);
  const kinds: Knock[] = ["ball_knock", "bucket_knock", "basket_knock"];
  for (const kind of kinds) for (let i = 0; i < 8; i++) play(kind, [0, 0, -18], 0.2);
  const from = heard().map((part) => part.from);
  from.forEach((at, i) => expect(at).toBeCloseTo(0.04 + i * 0.3));
  // Long enough for a thud, and over before the next one in the recording.
  for (const { seconds } of heard()) expect(seconds).toBeLessThan(0.3 - 0.05);
  expect(start.mock.calls[0]![1]).toMatchObject({ gain: 0.2, destination: "there", when: 2.05 });
});

it("doesn't repeat the same one in the same way", () => {
  const { play, heard } = setUp(recording);
  for (let i = 0; i < 40; i++) play("ball_knock", null, 0.2);
  expect(new Set(heard().map(({ from, rate }) => `${from.toFixed(2)} ${rate}`)).size).toBe(40);
});

it("is silent until the recording is there", () => {
  const { play, start } = setUp(undefined);
  play("bucket_knock", null, 0.2);
  expect(start).not.toHaveBeenCalled();
});
