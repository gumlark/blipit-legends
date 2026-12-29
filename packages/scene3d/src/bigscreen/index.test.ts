import { describe, expect, it } from "vitest";

import { callsIn, drawShow, type ShowFrame } from ".";
import { handsAt } from "./clap";
import { loudnessAt } from "./meter";
import { recorder } from "./recorder.testHelper";

const KINDS = ["derby", "caps", "clap", "meter"] as const;

const ENDINGS = {
  derby: "WINS!",
  caps: "IT WAS NUMBER",
  clap: "THANK YOU!",
  meter: "THAT IS LOUD!",
};

const frame = (over: Partial<ShowFrame>): ShowFrame => ({
  width: 1024,
  height: 432,
  time: 0,
  duration: 12,
  show: "derby",
  seed: "game",
  park: "Harbor Light Park",
  home: "Tides",
  colors: ["#12305e", "#f2542d"],
  ...over,
});

const callsFor = (over: Partial<ShowFrame>): string[] => {
  const { g, calls } = recorder();
  drawShow(g, frame(over));
  return calls;
};

const shows = (calls: string[], text: string): boolean =>
  calls.some((call) => call.startsWith("fillText(") && call.includes(text));

describe("the big screen", () => {
  it.each(KINDS)("draws %s cleanly at any length and time", (show) => {
    for (const duration of [4, 5.5, 8.9, 9, 13, 30, 60])
      for (const [width, height] of [
        [1024, 432],
        [1024, 576],
        [300, 400],
      ] as const)
        for (let part = -0.1; part <= 1.3; part += 0.035) {
          const { g, depth, calls } = recorder();
          drawShow(g, frame({ show, duration, width, height, time: part * duration }));
          expect(depth()).toBe(0);
          expect(calls.length).toBeGreaterThan(40);
        }
  });

  it.each(KINDS)("ends %s in time and holds the last picture", (show) => {
    for (const duration of [4, 7, 20, 60]) {
      const last = callsFor({ show, duration, time: duration });
      expect(shows(last, ENDINGS[show])).toBe(true);
      expect(callsFor({ show, duration, time: duration + 100 })).toEqual(last);
    }
  });

  it("draws the same moment the same way in any order", () => {
    const { g, calls } = recorder();
    for (const time of [9, 2, 5]) drawShow(g, frame({ time }));
    expect(calls.slice(-callsFor({ time: 5 }).length)).toEqual(callsFor({ time: 5 }));
  });

  it("copes with a missing name, odd colors and an empty canvas", () => {
    for (const time of [0, 5, 12])
      for (const show of KINDS)
        expect(() =>
          callsFor({ show, time, home: "", park: "", colors: ["#fff", "teal"] }),
        ).not.toThrow();
    expect(callsFor({ width: 0 })).toEqual([]);
  });

  it("brings the hands together on every clap of the organ, and nowhere else", () => {
    const claps = [3, 3.6, 5];
    const apart = (time: number) => handsAt(claps, time).apart;
    expect(claps.map(apart)).toEqual([0, 0, 0]);
    expect([2.7, 3.3, 4.5, 5.5].map(apart)).toEqual([1, 1, 1, 1]);
    expect(callsFor({ show: "clap", time: 5, claps })).not.toEqual(
      callsFor({ show: "clap", time: 5, claps: [3, 3.6, 5.4] }),
    );
    // Without an organ the hands keep their own time.
    expect(callsFor({ show: "clap", time: 5, claps: [] })).toEqual(
      callsFor({ show: "clap", time: 5 }),
    );
  });

  it("says thank you once the organ has nothing more to clap to", () => {
    const thanks = (time: number) =>
      shows(callsFor({ show: "clap", duration: 16, time, claps: [3, 4, 8] }), "THANK YOU!");
    expect([5, 7.9, 10.5, 11.5].map(thanks)).toEqual([false, false, false, true]);
  });

  it("asks the crowd for more and more, while the needle climbs, sags and tops out", () => {
    expect(callsIn("derby", 16)).toEqual([]);
    expect(callsIn("caps", 16)).toEqual([]);
    for (const duration of [4, 8, 16]) {
      const calls = callsIn("meter", duration);
      expect(calls.map(({ call }) => call)).toEqual(["warm", "loud", "loudest"]);
      const [warm, loud, loudest] = calls.map(({ at }) => at) as [number, number, number];
      const level = (time: number) => loudnessAt(time, duration);
      expect(level(warm)).toBe(0);
      expect(level(warm + (loud - warm) * 0.72)).toBeGreaterThan(level(loud) + 0.05);
      expect(level(loudest)).toBeGreaterThan(0.9);
      expect(loudest).toBeLessThan(duration);
    }
    const [clap] = callsIn("clap", 16);
    expect(clap).toMatchObject({ call: "clap" });
  });
});
