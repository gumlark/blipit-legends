import { describe, expect, it } from "vitest";

import { renderFieldSound, SOUND_IDS } from "./fieldSounds";

const RATE = 16000;

describe("field sounds", () => {
  it.each(SOUND_IDS)("%s is clean, repeatable and varied", (sound) => {
    const first = renderFieldSound(sound, 0, RATE);
    const peak = first.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    expect(first.every(Number.isFinite)).toBe(true);
    expect(peak).toBeGreaterThan(0.3);
    expect(peak).toBeLessThanOrEqual(0.96);
    expect(Math.abs(first[first.length - 1])).toBeLessThan(0.001);
    expect(renderFieldSound(sound, 0, RATE)).toEqual(first);
    expect(renderFieldSound(sound, 1, RATE)).not.toEqual(first);
  });

  it("lands contact at once, so it meets the picture", () => {
    for (const sound of ["bat_solid", "bat_foul", "glove_pop", "mask", "shin"] as const) {
      const samples = renderFieldSound(sound, 0, RATE);
      const peak = samples.reduce(
        (best, v, i) => (Math.abs(v) > Math.abs(samples[best]) ? i : best),
        0,
      );
      expect(peak / RATE).toBeLessThan(0.012);
    }
  });

  it("keeps the net free of the low thump that made a bat before it sound hollow", () => {
    /** How strongly one pitch is in there. */
    const at = (samples: Float32Array, hz: number) => {
      const turn = (2 * Math.PI * hz) / RATE;
      const along = (wave: (x: number) => number) =>
        samples.reduce((sum, v, i) => sum + v * wave(i * turn), 0);
      return Math.hypot(along(Math.cos), along(Math.sin));
    };
    const band = (samples: Float32Array, from: number, to: number) => {
      let sum = 0;
      for (let hz = from; hz < to; hz += 20) sum += at(samples, hz) ** 2;
      return sum;
    };
    for (const take of [0, 1, 2]) {
      const net = renderFieldSound("net", take, RATE);
      expect(band(net, 60, 400)).toBeLessThan(0.1 * band(net, 700, 2600));
    }
  });

  /** How high a sound is: the slope of its wave grows with that. */
  const pitchOf = (samples: Float32Array): number => {
    const power = samples.reduce((sum, v) => sum + v * v, 0);
    const slope = samples.reduce((sum, v, i) => sum + (i ? (v - samples[i - 1]!) ** 2 : 0), 0);
    return (44100 / (2 * Math.PI)) * Math.sqrt(slope / power);
  };

  it.each([0, 1, 2, 3])("a ball thuds on the ground and doesn't tick, take %i", (take) => {
    const [grass, dirt] = (["grass", "dirt"] as const).map((sound) => renderFieldSound(sound, take, 44100)); // prettier-ignore
    expect(pitchOf(grass!)).toBeLessThan(600);
    expect(pitchOf(dirt!)).toBeLessThan(1000);
    expect(pitchOf(grass!)).toBeLessThan(pitchOf(dirt!));
  });

  it.each([0, 1, 2, 3])("a brush over the plate is a soft scrape and no knock, take %i", (take) => {
    const stroke = renderFieldSound("plate_brush", take, 44100);
    expect(pitchOf(stroke)).toBeGreaterThan(2500);
    // It comes on and goes off softly, within the time of one stroke.
    const loudest = (from: number, to: number) =>
      stroke
        .slice(from * 44100, to * 44100)
        .reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    expect(loudest(0, 0.01)).toBeLessThan(0.4 * loudest(0, 0.3));
    expect(loudest(0.26, 0.3)).toBeLessThan(0.3 * loudest(0, 0.3));
  });

  it.each([0, 1, 2, 3])("nets are cord and not chain link, take %i", (take) => {
    // Chain link rattles from 2 to 6 kHz.
    expect(pitchOf(renderFieldSound("screen", take, 44100))).toBeLessThan(900);
    expect(pitchOf(renderFieldSound("net", take, 44100))).toBeLessThan(1500);
    expect(pitchOf(renderFieldSound("backstop", take, 44100))).toBeLessThan(700);
    const screen = renderFieldSound("screen", take, RATE);
    const loudest = (from: number, to: number) =>
      screen.slice(from * RATE, to * RATE).reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    // It swells for a moment, as something soft does, and is over soon.
    expect(loudest(0, 0.002)).toBeLessThan(0.5 * loudest(0, 0.75));
    expect(loudest(0.55, 0.75)).toBeLessThan(0.1 * loudest(0, 0.75));
  });
});
