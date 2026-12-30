import type { SoundId, Touch } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { type Blow, blowOf, SQUARE } from "./blow";
import { muffle } from "./dsp";
import { renderFieldSound, TAKES } from "./fieldSounds";

const RATE = 44100;
const takes = Array.from({ length: TAKES }, (_, take) => take);
const heard = (sound: SoundId, blow: Partial<Blow> = {}, take = 0) =>
  renderFieldSound(sound, take, RATE, { ...SQUARE, ...blow });

const peakOf = (samples: Float32Array) =>
  samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
/** How high a sound is: the slope of its wave grows with that. */
const pitchOf = (samples: Float32Array): number => {
  const power = samples.reduce((sum, v) => sum + v * v, 0);
  const slope = samples.reduce((sum, v, i) => sum + (i ? (v - samples[i - 1]!) ** 2 : 0), 0);
  return (RATE / (2 * Math.PI)) * Math.sqrt(slope / power);
};

const SHAPED: SoundId[] = [
  "bat_solid",
  "glove_pop",
  "grass",
  "dirt",
  "wall",
  "mask",
  "helmet",
  "body",
  "chest",
  "shin",
];
const LEVELLED_BY_GAIN = new Set<SoundId>(["grass", "dirt", "wall"]);

describe("a sound that follows the blow", () => {
  it.each(SHAPED)("%s is what it always was for a hard, square one", (sound) => {
    for (const take of takes)
      expect(heard(sound, {}, take)).toEqual(renderFieldSound(sound, take, RATE));
  });

  it.each(SHAPED)("%s is duller the softer it is, and never louder", (sound) => {
    for (const take of takes) {
      const [soft, middle, full] = [0, 0.5, 1].map((hard) => heard(sound, { hard }, take));
      expect(pitchOf(soft!)).toBeLessThan(pitchOf(full!));
      expect(peakOf(soft!)).toBeLessThanOrEqual(peakOf(middle!) + 1e-6);
      expect(peakOf(middle!)).toBeLessThanOrEqual(peakOf(full!) + 1e-6);
      if (!LEVELLED_BY_GAIN.has(sound)) expect(peakOf(soft!)).toBeLessThan(0.5 * peakOf(full!));
    }
  });

  it("nothing is louder than a bat that hits it square, however it is hit", () => {
    const crack = peakOf(heard("bat_solid"));
    for (const sound of [...SHAPED, "bat_foul", "bat_weak", "glove_catch"] as const)
      for (const hard of [0, 0.5, 1])
        for (const brush of [0, 0.5, 1])
          for (const miss of [-1, 0, 1]) {
            const samples = heard(sound, { hard, brush, miss });
            expect(samples.every(Number.isFinite)).toBe(true);
            expect(peakOf(samples)).toBeLessThanOrEqual(crack + 1e-6);
          }
  });

  it("a bat hums without its crack off the best spot, and longest by the hands", () => {
    const late = (samples: Float32Array) =>
      Math.sqrt(samples.slice(0.08 * RATE, 0.13 * RATE).reduce((sum, v) => sum + v * v, 0)) /
      peakOf(samples);
    for (const take of takes) {
      const [hands, sweet, tip] = [-1, 0, 1].map((miss) => heard("bat_solid", { miss }, take));
      expect(pitchOf(hands!)).toBeLessThan(0.8 * pitchOf(sweet!));
      expect(pitchOf(tip!)).toBeLessThan(0.8 * pitchOf(sweet!));
      expect(late(hands!)).toBeGreaterThan(late(tip!));
      expect(late(tip!)).toBeGreaterThan(late(sweet!));
    }
  });

  it("a ball that is only brushed ticks instead of thumping", () => {
    /** The share of it below 600 Hz. */
    const thump = (samples: Float32Array) => {
      const low = muffle(samples.slice(), RATE, 600);
      return low.reduce((s, v) => s + v * v, 0) / samples.reduce((s, v) => s + v * v, 0);
    };
    for (const take of takes)
      expect(thump(heard("bat_foul", { brush: 1 }, take))).toBeLessThan(
        0.6 * thump(heard("bat_foul", {}, take)),
      );
  });

  it("nobody is hurt by what hits a player: it is dull, and a helmet knocks higher", () => {
    for (const take of takes) {
      const [body, chest, shin, helmet, mask] = (
        ["body", "chest", "shin", "helmet", "mask"] as const
      ).map((sound) => pitchOf(heard(sound, {}, take)));
      expect(body).toBeLessThan(700);
      expect(chest).toBeLessThan(800);
      expect(Math.max(body!, chest!)).toBeLessThan(Math.min(shin!, helmet!));
      expect(helmet).toBeLessThan(mask!);
    }
  });
});

describe("the blow that a touch makes", () => {
  const blow = (sound: SoundId, speed: number, more: Partial<Touch> = {}) =>
    blowOf(sound, { speed, slip: 0, ...more });

  it("leaves a ball that is squared up at the full crack", () => {
    // Slower ones than nine in ten line drives, a little off the best spot, and with some spin.
    expect(blow("bat_solid", 60, { slip: 20, off: -0.04 })).toEqual({ ...SQUARE, miss: -0 });
  });

  it("tells a nicked foul from a jammed one and one off the tip", () => {
    expect(blow("bat_foul", 20, { slip: 60 })).toMatchObject({ brush: 1 });
    expect(blow("bat_foul", 20)!.hard).toBeLessThan(0.3);
    expect(blow("bat_foul", 60, { off: -0.2 })!.miss).toBe(-1);
    expect(blow("bat_foul", 60, { off: 0.15 })!.miss).toBe(1);
  });

  it("hears a toss, a throw and a fastball in the same glove", () => {
    const hard = [8, 20, 40].map((speed) => blow("glove_pop", speed)!.hard);
    expect(hard).toEqual([...hard].sort((a, b) => a - b));
    expect(hard[0]).toBeLessThan(0.2);
    expect(hard[2]).toBe(1);
  });

  it("has nothing to say about nets, seats and steps", () => {
    for (const sound of ["screen", "net", "seats", "run_steps", "bat_miss"] as const)
      expect(blow(sound, 30)).toBeNull();
  });
});
