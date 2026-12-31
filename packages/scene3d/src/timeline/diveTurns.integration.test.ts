import { expect, it } from "vitest";

import type { Opening } from "../motion/reach";
import { DEG, dot, rotate } from "../motion/vec";
import { handPoint, handTurn } from "./sampling";
import type { ActorTrack } from "./types";

/** Seconds of the catch, and until the ball is out of the glove again. */
const [CATCH, OUT] = [1.46, 1.493];
/** Degrees that a glove may turn in a sixtieth of a second while the ball is in it. */
const TURNS = 20;

const dive = (throws: "L" | "R", openings: readonly Opening[]): ActorTrack => {
  const track: ActorTrack = {
    role: "3B",
    team: 0,
    playerId: null,
    physique: { height: 1, power: 0, heavy: 0, lean: 0 },
    throws,
    reaches: [],
    equipment: { head: "cap", glove: "field" },
    visible: [0, 4],
    path: [
      { t: 0, at: [0, 34], yaw: 0 },
      { t: 1, at: [0, 38], yaw: 0 },
      { t: 1.6, at: [0, 40], yaw: 0 },
      { t: 4, at: [0, 40], yaw: 0 },
    ],
    segments: [
      { t0: 0, t1: 1, motion: "run", offset: 0, params: { side: throws } },
      { t0: 1, t1: 4, motion: "field_dive", offset: 0, params: { side: throws } },
    ],
  };
  const target = handPoint(track, CATCH, "glove");
  track.reaches = openings.map((opens, i) => ({
    hand: "glove",
    target,
    t: [CATCH, OUT][i],
    ease: 0.25,
    opens,
  }));
  return track;
};

const palmAt = (track: ActorTrack, t: number) => rotate(handTurn(track, t, "glove"), [0, 1, 0]);

/** Seen in games: the glove of a diving third baseman looked away for a moment as he dropped the ball. */
it.each(["R", "L"] as const)(
  "a glove on a dive turns to the ball once, not again for each of two openings (throws %s)",
  (throws) => {
    const sign = throws === "R" ? -1 : 1;
    const first = { elbow: 1.2 * sign, turn: 1.4 * sign, bend: 0.4, exact: true } as const;
    const track = dive(throws, [first, { ...first, turn: 1.6 * sign, bend: 0.3 }]);
    for (let t = CATCH - 1 / 60; t < OUT + 0.1; t += 1 / 240) {
      const [now, next] = [palmAt(track, t), palmAt(track, t + 1 / 60)];
      const turned = Math.acos(Math.min(1, dot(now, next))) / DEG;
      expect(turned, `${t.toFixed(3)} s`).toBeLessThan(TURNS);
    }
  },
);
