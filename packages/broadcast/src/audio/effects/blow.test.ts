import type { Touch } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { type Blow, blowOf, SQUARE } from "./blow";
import { muffle } from "./dsp";
import { type MadeSound, renderFieldSound, TAKES } from "./fieldSounds";

const RATE = 44100;
const takes = Array.from({ length: TAKES }, (_, take) => take);
const heard = (sound: MadeSound, blow: Partial<Blow> = {}, take = 0) =>
  renderFieldSound(sound, take, RATE, { ...SQUARE, ...blow });

const peakOf = (samples: Float32Array) =>
  samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
/** How high a sound is: the slope of its wave grows with that. */
const pitchOf = (samples: Float32Array): number => {
  const power = samples.reduce((sum, v) => sum + v * v, 0);
  const slope = samples.reduce((sum, v, i) => sum + (i ? (v - samples[i - 1]!) ** 2 : 0), 0);
  return (RATE / (2 * Math.PI)) * Math.sqrt(slope / power);
};

const SHAPED: MadeSound[] = [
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
const LEVELLED_BY_GAIN = new Set<MadeSound>(["grass", "dirt", "wall"]);

/** Peak and height of each, measured from the sounds that were approved. */
const APPROVED = {
  bat_solid: [0.95, 4925.4],
  glove_pop: [0.8, 5203.3],
  grass: [0.45, 398.3],
  dirt: [0.55, 747.2],
  wall: [0.75, 1044.6],
  mask: [0.75, 4681.1],
  helmet: [0.75, 1030.3],
  body: [0.6, 482.2],
  chest: [0.65, 623.7],
  shin: [0.65, 1231.7],
} as Partial<Record<MadeSound, readonly [peak: number, pitch: number]>>;

describe("a sound that follows the blow", () => {
  it.each(SHAPED)("%s is what it always was for a hard, square one", (sound) => {
    const samples = renderFieldSound(sound, 0, RATE);
    expect(heard(sound)).toEqual(samples);
    const [peak, pitch] = APPROVED[sound]!;
    expect(peakOf(samples)).toBeCloseTo(peak, 3);
    expect(Math.abs(pitchOf(samples) / pitch - 1)).toBeLessThan(0.001);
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
  const blow = (sound: MadeSound, speed: number, more: Partial<Touch> = {}) =>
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

  it("makes a weak grounder duller than a line drive, though the bat was as fast", () => {
    // The middle ones of three whole games.
    const weak = blow("bat_weak", 63, { slip: 25, off: 0.06, out: 35.7 })!;
    const drive = blow("bat_solid", 69, { slip: 14, off: 0.033, out: 43 })!;
    expect(drive).toEqual(SQUARE);
    expect(weak.hard).toBeLessThan(0.8);
    for (const take of takes)
      expect(pitchOf(heard("bat_weak", weak, take))).toBeLessThan(
        0.9 * pitchOf(heard("bat_solid", drive, take)),
      );
  });

  it("leaves the usual landings as they are, and only dulls a ball that hardly hops", () => {
    expect(blow("grass", 3.8, { slip: 7 })).toEqual(SQUARE);
    expect(blow("dirt", 9, { slip: 15 })).toEqual(SQUARE);
    expect(blow("grass", 1)!.hard).toBeLessThan(0.5);
    expect(blow("dirt", 5, { slip: 40 })!.brush).toBe(1);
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
