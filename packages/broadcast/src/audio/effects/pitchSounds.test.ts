import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { describe, expect, it } from "vitest";

import { FakeAudioContext, type FakeNode, type FakeParam } from "../fakeAudio.testHelper";
import { createSounding } from "../sounding";
import type { Stage } from "../stage";
import { createFieldPlayer } from "./fieldPlayer";
import { renderFieldSound } from "./fieldSounds";

const RATE = 16000;
const PLATE: Vec3 = [0, 0.9, 0];

const throwOne = (seconds?: number) => {
  const ctx = new FakeAudioContext();
  const audio = ctx as unknown as BaseAudioContext;
  const stage = { place: () => ({ node: ctx.destination, seconds: 0 }) } as unknown as Stage;
  const player = createFieldPlayer(audio, stage, createSounding(audio));
  const hiss = player.play("pitch_hiss", PLATE, 0.5, seconds)!;
  const find = (kind: string) => ctx.nodes.find((node) => node.kind === kind)!;
  const swell = [...find("filter").outputs][0] as FakeNode;
  return { ctx, hiss, air: find("source"), swell: (swell.gain as FakeParam).events };
};

describe("the hiss of a pitch", () => {
  // The last two are practice, where the ball may come in slower than life.
  it.each([0.4, 0.5, 0.9, 1.75])("swells until the ball is there after %s s", (seconds) => {
    const { air, swell } = throwOne(seconds);
    const [loudest] = swell.toSorted((a, b) => b.value - a.value);
    expect(loudest!.value).toBe(1);
    expect(loudest!.at).toBeCloseTo(seconds, 5);
    const before = swell.filter(({ at }) => at <= seconds + 1e-9).map(({ value }) => value);
    expect(before).toEqual(before.toSorted((a, b) => a - b));
    expect(before[4]).toBeLessThan(0.05);
    expect(air.stopAt).toBeCloseTo(seconds + 0.05, 5);
  });

  it("ends when the ball does, if that changes on its way", () => {
    const { ctx, hiss, air } = throwOne(1.6);
    ctx.advance(0.5);
    hiss.lasts(0.2);
    expect(air.stopAt).toBeCloseTo(0.75, 5);
    ctx.advance(0.21);
    // It is there, so nothing starts it over.
    hiss.lasts(1);
    expect(air.stopAt).toBeCloseTo(0.75, 5);
    ctx.advance(0.1);
    expect(air.ended).toBe(true);
  });

  it("goes on from where it was, without a jump", () => {
    const { ctx, hiss } = throwOne(1);
    const swell = () => {
      const node = [...ctx.nodes.find(({ kind }) => kind === "filter")!.outputs][0] as FakeNode;
      return (node.gain as FakeParam).events;
    };
    const was = swell().find(({ at }) => at === 0.5)!.value;
    ctx.advance(0.5);
    hiss.lasts(0.1);
    expect(swell().find(({ kind, at }) => kind === "set" && at === 0.5)!.value).toBeCloseTo(was, 5);
  });

  it("has no beat in it, which sounded like a drone", () => {
    const hiss = renderFieldSound("pitch_hiss", 0, RATE);
    const STEP = RATE / 1000;
    const loud = Array.from({ length: hiss.length / STEP }, (_, i) =>
      Math.hypot(...hiss.subarray(i * STEP, (i + 1) * STEP)),
    );
    const mean = loud.reduce((sum, v) => sum + v, 0) / loud.length;
    /** By how much of itself it gets louder and softer, so many times a second. */
    const beats = (hz: number) => {
      const along = (wave: (x: number) => number) =>
        loud.reduce((sum, v, i) => sum + (v - mean) * wave((2 * Math.PI * hz * i) / 1000), 0);
      return (2 * Math.hypot(along(Math.cos), along(Math.sin))) / loud.length / mean;
    };
    for (let hz = 5; hz <= 200; hz++) expect(beats(hz), `${hz} a second`).toBeLessThan(0.05);
  });

  it("stays well below the bat and the mitt", () => {
    const peak = (sound: "pitch_hiss" | "pitch_effort" | "bat_solid" | "glove_pop") =>
      renderFieldSound(sound, 0, RATE).reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    for (const quiet of ["pitch_hiss", "pitch_effort"] as const)
      for (const loud of ["bat_solid", "glove_pop"] as const)
        expect(peak(quiet)).toBeLessThan(peak(loud) * 0.6);
  });
});

it("cuts a swing short without a click", () => {
  const ctx = new FakeAudioContext();
  const audio = ctx as unknown as BaseAudioContext;
  const stage = { place: () => ({ node: ctx.destination, seconds: 0 }) } as unknown as Stage;
  const swish = createFieldPlayer(audio, stage, createSounding(audio)).play("bat_miss", PLATE, 1);
  ctx.advance(0.1);
  swish.lasts(0);
  const source = ctx.nodes.find(({ kind }) => kind === "source")!;
  expect(source.stopAt).toBeCloseTo(0.12, 5);
  const { events } = ([...source.outputs][0] as FakeNode).gain as FakeParam;
  expect(events.at(-1)).toMatchObject({ value: 0, at: 0.1 });
});
