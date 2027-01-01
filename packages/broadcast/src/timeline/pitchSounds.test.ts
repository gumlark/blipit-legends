import type { Cue } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { samplePitch } from "./samples.testHelper";

type Sound = Extract<Cue, { kind: "sound" }>;

const soundsOf = (cues: readonly Cue[]) => cues.filter((cue): cue is Sound => cue.kind === "sound");
/** A hard pitch, a slow one and one that is hit. */
const pitches = [
  samplePitch("ball", { pitchType: "fastball" }),
  samplePitch("ball", { pitchType: "curveball" }),
  samplePitch("single"),
].map((event) => {
  const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
  const sounds = soundsOf(script.cues);
  const [hiss, ...more] = sounds.filter(({ sound }) => sound === "pitch_hiss");
  const effort = sounds.find(({ sound }) => sound === "pitch_effort")!;
  const thrown = script.ball.find((s) => s.kind === "flight" && s.t1 > hiss.t + 0.1)!;
  const then = sounds.find(
    ({ sound, t }) => t > hiss.t && (sound.startsWith("bat_") || sound.startsWith("glove_")),
  )!;
  return { hiss, more, effort, thrown, then };
});

it("lets every pitch be heard from the hand to the plate", () => {
  for (const { hiss, more, effort, thrown, then } of pitches) {
    expect(more).toEqual([]);
    expect(hiss.t).toBeCloseTo(thrown.t0, 5);
    expect(effort.t).toBeLessThan(hiss.t);
    expect(hiss.t - effort.t).toBeLessThan(0.1);
    // Over as the bat or the mitt is heard, and quieter than either.
    expect(hiss.t + hiss.seconds!).toBeLessThan(then.t + 0.005);
    expect(hiss.t + hiss.seconds!).toBeGreaterThan(then.t - 0.06);
    expect(hiss.gain).toBeLessThan(then.gain);
  }
  expect(pitches[2].then.sound).toMatch(/^bat_/);
});

it("makes a hard pitch louder and shorter", () => {
  const [hard, slow] = pitches;
  expect(slow.hiss.seconds! - hard.hiss.seconds!).toBeGreaterThan(0.03);
  expect(hard.hiss.gain).toBeGreaterThan(slow.hiss.gain + 0.05);
  expect(hard.effort.gain).toBeGreaterThan(slow.effort.gain);
});
