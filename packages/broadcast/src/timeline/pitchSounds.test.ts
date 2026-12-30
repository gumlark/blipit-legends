import type { Cue } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";

type Sound = Extract<Cue, { kind: "sound" }>;

const PITCHES = 40;
const game = startEngineGame(11);
for (let i = 0; i < PITCHES; i++) game.pitch();
const scripts = game
  .events()
  .filter((event) => event.kind === "pitch")
  .map((event) => buildPlayScript(event, { stage: null, pacing: "realistic" }));

const soundsOf = (cues: readonly Cue[]) => cues.filter((cue): cue is Sound => cue.kind === "sound");
const pitches = scripts.map((script) => {
  const sounds = soundsOf(script.cues);
  const [hiss, ...more] = sounds.filter(({ sound }) => sound === "pitch_hiss");
  const effort = sounds.find(({ sound }) => sound === "pitch_effort")!;
  const thrown = script.ball.find((s) => s.kind === "flight" && s.t1 > hiss.t + 0.1)!;
  const then = sounds.find(
    ({ sound, t }) => t > hiss.t && (sound.startsWith("bat_") || sound.startsWith("glove_")),
  );
  return { hiss, more, effort, thrown, then };
});

it("lets every pitch be heard from the hand to the plate", () => {
  expect(pitches.length).toBeGreaterThan(20);
  for (const { hiss, more, effort, thrown, then } of pitches) {
    expect(more).toEqual([]);
    expect(hiss.t).toBeCloseTo(thrown.t0, 5);
    expect(effort.t).toBeLessThan(hiss.t);
    expect(hiss.t - effort.t).toBeLessThan(0.1);
    // Over as the bat or the mitt is heard, and quieter than either.
    if (!then) continue;
    expect(hiss.t + hiss.seconds!).toBeLessThan(then.t + 0.005);
    expect(hiss.t + hiss.seconds!).toBeGreaterThan(then.t - 0.06);
    expect(hiss.gain).toBeLessThan(then.gain);
  }
  expect(pitches.filter(({ then }) => then).length).toBeGreaterThan(15);
});

it("makes a hard pitch louder and shorter", () => {
  const byLength = [...pitches].sort((a, b) => a.hiss.seconds! - b.hiss.seconds!);
  const [hardest, slowest] = [byLength[0], byLength.at(-1)!];
  expect(slowest.hiss.seconds! - hardest.hiss.seconds!).toBeGreaterThan(0.03);
  expect(hardest.hiss.gain).toBeGreaterThan(slowest.hiss.gain + 0.05);
  expect(hardest.effort.gain).toBeGreaterThan(slowest.effort.gain);
});
