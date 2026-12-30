import { describe, expect, it } from "vitest";

import { getMotionInfo } from "../motion";
import { sampleActor } from "./sampling";
import type { ActorSegment, ActorTrack } from "./types";

const { duration, markers } = getMotionInfo("bat_swing", { side: "R" });
const CONTACT = markers.contact ?? 0;
/** A short load and a very quick way down, so that contact comes while the feet still get going. */
const LOAD = 1.5;
const CUT = CONTACT * 0.5;
const starts = 1;
const cut = starts + CUT / LOAD;
const meets = cut + (CONTACT - CUT) / 10;

const batter = (segments: ActorSegment[]): ActorTrack => ({
  role: "batter",
  team: 0,
  playerId: null,
  physique: { height: 1, power: 0, heavy: 0, lean: 0 },
  throws: "R",
  reaches: [],
  equipment: { head: "helmet", glove: "none", batUntil: 9 },
  visible: [0, 9],
  path: [{ t: 0, at: [-1, 0], yaw: 0 }],
  segments,
});
const params = { side: "R" } as const;
const swing = { motion: "bat_swing", params } as const;
const track = batter([
  { motion: "bat_stance", t0: 0, t1: starts, offset: 0, params },
  { ...swing, t0: starts, t1: cut, offset: 0, rate: LOAD },
  { ...swing, t0: cut, t1: meets, offset: CUT, rate: 10 },
  { ...swing, t0: meets, t1: meets + duration - CONTACT, offset: CONTACT, rate: 1 },
  { motion: "bat_recover", t0: meets + duration - CONTACT, t1: 9, offset: 0, params },
]);
/** The same swing at its own speed, long after anything that came before. */
const usual = batter([{ ...swing, t0: 0, t1: 9, offset: 0 }]);

describe("a swing in parts that run at different speeds", () => {
  it("goes by the clock of the part that is on, also while the change into it is going on", () => {
    for (const after of [0, 0.03, 0.1]) {
      const { handR } = sampleActor(track, meets + after).pose;
      const goal = sampleActor(usual, CONTACT + after).pose.handR;
      const off = Math.hypot(...handR.map((v, i) => v - goal[i]));
      expect(off, `${after} s after contact`).toBeLessThan(0.12);
    }
  });

  it("has no jump after contact", () => {
    let was = sampleActor(track, meets).pose.handR;
    for (let t = meets; t < meets + 0.6; t += 1 / 120) {
      const is = sampleActor(track, t).pose.handR;
      expect(Math.hypot(...is.map((v, i) => v - was[i])), t.toFixed(2)).toBeLessThan(0.12);
      was = is;
    }
  });
});
