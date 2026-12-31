import { describe, expect, it } from "vitest";

import { lookAhead, sampleActor } from "./sampling";
import type { ActorTrack } from "./types";

const SECONDS = 5;
const FRAME = 1 / 60;

/** Runs, and tells when a look is worked out for him. */
const runner = () => {
  let asked = 0;
  const equipment = { head: "cap", glove: "field" } as const;
  const track: ActorTrack = {
    role: "3B",
    team: 0,
    playerId: null,
    physique: { height: 1, power: 0, heavy: 0, lean: 0 },
    throws: "R",
    reaches: [],
    get equipment() {
      asked++;
      return equipment;
    },
    visible: [0, SECONDS],
    path: [
      { t: 0, at: [0, 30], yaw: 0 },
      { t: SECONDS, at: [0, 60], yaw: 0 },
    ],
    segments: [
      {
        t0: 0,
        t1: SECONDS,
        motion: "run",
        offset: 0,
        params: { side: "R" },
      },
    ],
  };
  /** Whether this picture works out his next look. */
  const ahead = (t: number): boolean => {
    const before = asked;
    lookAhead(track, t);
    return asked > before;
  };
  return { track, ahead };
};

describe("looks worked out ahead of a picture", () => {
  it("leave every pose as it is", () => {
    const [plain, helped] = [runner(), runner()];
    for (let t = 0; t < SECONDS; t += FRAME) {
      expect(sampleActor(helped.track, t)).toEqual(sampleActor(plain.track, t));
      helped.ahead(t);
    }
  });

  it("come at different moments for different people", () => {
    const people = Array.from({ length: 12 }, runner);
    const perPicture: number[] = [];
    for (let t = 0; t < SECONDS; t += FRAME) {
      let worked = 0;
      for (const { track, ahead } of people) {
        sampleActor(track, t);
        if (ahead(t)) worked++;
      }
      perPicture.push(worked);
    }
    // Sixteen looks a second for each of twelve: a bit over three a picture. All at once it was twelve.
    const all = perPicture.reduce((sum, worked) => sum + worked);
    expect(all).toBeGreaterThan(12 * 12 * SECONDS);
    expect(Math.max(...perPicture.slice(5))).toBeLessThanOrEqual(5);
  });
});
