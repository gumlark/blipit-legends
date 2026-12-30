import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { isOnDirt } from "@blipit/scene3d/field/surface";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { ballLands } from "./ballLands";

const G: Vec3 = [0, -9.8, 0];
const fly = (t0: number, t1: number, from: Vec3, to: Vec3): BallSegment => ({
  ...{ t0, t1, from, to, kind: "flight", accel: G },
});
const HIT = 10;
const BAT: Vec3 = [0, 1, 0];
const lies = (t0: number, at: Vec3): BallSegment => ({ t0, t1: 99, kind: "dead", at });
const soundsOf = (...ball: BallSegment[]) => ballLands(ball, HIT);

/** On the ground beside first base, so many metres in from the wall. */
const onFoulSide = (metres: number): Vec3 => {
  const x = Array.from({ length: 600 }, (_, i) => 15 + i / 20).find((far) => distanceToWall(far, 0) < metres)!; // prettier-ignore
  return [x, 0.04, 0];
};
const further = ([x, y, z]: Vec3): Vec3 => [x + 2, y, z];

describe("a ball that comes down", () => {
  it("thuds on the grass at every bounce, softer each time, and not while it rolls", () => {
    const [one, two, end]: Vec3[] = [[0, 0.04, -80], [0, 0.04, -90], [0, 0.04, -94]]; // prettier-ignore
    const heard = soundsOf(
      fly(HIT, 14, BAT, one),
      fly(14, 15, one, two),
      { ...fly(15, 17, two, end), accel: [0, 0, 0] } as BallSegment,
      lies(17, end),
    );
    expect(heard.map(({ sound, t }) => [sound, t])).toEqual([["grass", 14], ["grass", 15]]); // prettier-ignore
    expect(heard[1]!.gain).toBeLessThan(heard[0]!.gain);
    expect(heard[0]!.gain).toBeLessThanOrEqual(0.75);
  });

  it("knows the dirt of the infield, the lanes, the mound and the warning track", () => {
    for (const at of [[0, -1], [0, -18], [10, -10], [12, -34], [0, -120], [19.4, -19.4]] as const) // prettier-ignore
      expect(isOnDirt(at), `${at}`).toBe(true);
    for (const at of [
      [0, -26],
      [0, -60],
      [6, -14],
      [40, -80],
      [30, 0],
    ] as const)
      expect(isOnDirt(at), `${at}`).toBe(false);
    const at: Vec3 = [12, 0.04, -34];
    expect(soundsOf(fly(HIT, 12, BAT, at), lies(12, at))).toMatchObject([{ sound: "dirt" }]);
  });

  it("stays behind the crack when it hits the dirt in front of the plate", () => {
    const at: Vec3 = [0, 0.04, -2];
    const chop = (t: number) => ({ ...fly(HIT, t, BAT, at), accel: [0, -200, 0] }) as BallSegment;
    const [soon] = soundsOf(chop(HIT + 0.08), lies(HIT + 0.08, at));
    expect(soon!.gain).toBeLessThan(0.2);
  });

  it("bangs off the wall, and clatters in the seats", () => {
    const wall: Vec3 = [0, 1.5, -121.5];
    const back: Vec3 = [0, 0.04, -118.5];
    const heard = soundsOf(fly(HIT, 14, BAT, wall), fly(14, 14.6, wall, back), lies(14.6, back));
    expect(heard.map(({ sound }) => sound)).toEqual(["wall", "dirt"]);
    const seat: Vec3 = [0, 6, -130];
    expect(soundsOf(fly(HIT, 15, BAT, seat), lies(15, seat))).toMatchObject([{ sound: "seats" }]);
  });

  it("bangs off the wall beside the field when a fast foul stops there, not when it rolls out", () => {
    const by = onFoulSide(0.5);
    const rolls = (from: Vec3, t1: number, to = by) => ({ ...fly(11, t1, from, to), accel: [0, 0, 0] }) as BallSegment; // prettier-ignore
    const first: Vec3 = [12, 0.04, 1];
    const to = (t: number) => soundsOf(fly(HIT, 11, BAT, first), rolls(first, t), lies(t, by));
    expect(to(12.2).map(({ sound }) => sound)).toEqual(["grass", "wall"]);
    expect(to(30)).toHaveLength(1);
    // No wall anywhere near: it was only drawn up to there.
    const open = onFoulSide(10);
    expect(soundsOf(fly(HIT, 11, BAT, first), rolls(first, 11.6, open), lies(11.6, open))).toHaveLength(1); // prettier-ignore
  });

  it("knows the dirt along the wall beside the field", () => {
    const [near, far] = [onFoulSide(3), onFoulSide(8)].map(
      (at) => soundsOf(fly(HIT, 13, BAT, at), fly(13, 13.4, at, further(at)))[0]!.sound,
    );
    expect([near, far]).toEqual(["dirt", "grass"]);
  });

  it("knocks once beyond the fence, also when the ball goes on from there", () => {
    const [seat, sinks]: Vec3[] = [[0, 5, -130], [0, -1.5, -131]]; // prettier-ignore
    const heard = soundsOf(fly(HIT, 14, BAT, seat), fly(14, 15, seat, sinks), lies(15, sinks));
    expect(heard).toMatchObject([{ sound: "seats", t: 14 }]);
  });

  it("is silent in a glove, behind the wall and on the way through the air", () => {
    const high: Vec3 = [0, 20, -50];
    const glove: Vec3 = [0, 2, -90];
    const held: BallSegment = { t0: 14, t1: 99, kind: "held", by: "CF", hand: "glove" };
    const on = { ...fly(12, 14, high, glove), continuation: true } as BallSegment;
    expect(soundsOf(fly(HIT, 12, BAT, high), on, held)).toEqual([]);
    const gone: Vec3 = [0, -1.5, -128];
    expect(soundsOf(fly(HIT, 15, BAT, gone), lies(15, gone))).toEqual([]);
  });

  it("ends when somebody has the ball: a throw that bounces is not a hit", () => {
    const at: Vec3 = [0, 0.04, -60];
    const held: BallSegment = { t0: 13, t1: 14, kind: "held", by: "CF", hand: "glove" };
    const thrown = fly(14, 15, [0, 2, -60], [0, 0.04, -40]);
    const heard = soundsOf(fly(HIT, 12, BAT, at), fly(12, 13, at, [0, 0.5, -65]), held, thrown, lies(15, [0, 0.04, -40])); // prettier-ignore
    expect(heard).toHaveLength(1);
  });
});
