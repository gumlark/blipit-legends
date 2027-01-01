import { describe, expect, it, vi } from "vitest";

import { type FootPush, footPushes } from "./footPushes";
import { runner } from "./runner.testHelper";
import { sampleRoot } from "./sampling";
import { softGive } from "./softGive";

vi.mock(
  "./sampling",
  (): Pick<typeof import("./sampling"), "sampleRoot"> => ({ sampleRoot: vi.fn() }),
);
vi.mock(
  "./footPushes",
  (): Pick<typeof import("./footPushes"), "footPushes"> => ({ footPushes: vi.fn() }),
);
const track = runner([0, 0]);
const step: FootPush = {
  kg: 100,
  side: "l",
  at: [0, 0],
  lands: 1,
  lifts: 1.2,
  dirt: false,
  load: 981,
  force: [0, 0],
};
const face = (yaw: number) =>
  vi.mocked(sampleRoot).mockReturnValue({ at: [0, 0], travelled: 0, speed: 0, yaw });

describe("tissue response in the player's own frame", () => {
  it("rests before a step, under body weight and after settling", () => {
    face(0);
    vi.mocked(footPushes).mockReturnValue([step]);
    for (const t of [0.9, 1.1, 1.9]) expect(Math.hypot(...softGive(track, t))).toBeCloseTo(0, 10);
  });

  it("rotates the same force with the player and caps the combined excursion", () => {
    vi.mocked(footPushes).mockReturnValue([{ ...step, force: [10000, 0], load: 9000 }]);
    face(0);
    const first = softGive(track, 1.08);
    expect(first[0]).toBeGreaterThan(0);
    expect(first[1]).toBeLessThan(0);
    expect(Math.hypot(...first)).toBeLessThanOrEqual(0.02500001);
    face(Math.PI / 2);
    const turned = softGive(track, 1.08);
    expect(turned[2]).toBeCloseTo(first[0], 10);
    expect(turned[0]).toBeCloseTo(0, 10);
    expect(turned[1]).toBeCloseTo(first[1], 10);
  });

  it("floats between steps only while a second footfall is imminent", () => {
    face(0);
    vi.mocked(footPushes).mockReturnValue([step, { ...step, side: "r", lands: 1.35, lifts: 1.55 }]);
    expect(softGive(track, 1.27)[1]).toBeGreaterThan(0);
    vi.mocked(footPushes).mockReturnValue([step, { ...step, side: "r", lands: 1.8, lifts: 2 }]);
    expect(softGive(track, 1.27)[1]).toBeCloseTo(0, 10);
  });
});
