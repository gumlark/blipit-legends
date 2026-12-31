import type { BallPath } from "@blipit/engine";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";

import { battedKeys } from "./recordedBall";

/** A ball that hops off the ground at its tenth tick and off a wall at its twentieth. */
export const path: BallPath = {
  startTick: 0,
  lands: 10,
  leaves: null,
  points: [
    [0, 0, 1, 0],
    [5, 0, 0.6, -4],
    [10, 0, 0, -8],
    [15, 0, 0.4, -11],
    [20, 0, 0.5, -14],
    [25, 5, 0.1, -13],
  ],
  spins: [
    [0, 180, 0, 10],
    [10, -120, 0, -3],
    [20, 90, 0, 4],
  ],
};
/** The same as the playback takes it in, from the bat on. */
export const keys = battedKeys(path, { t0: 0, from: [0, 1 + BALL_RADIUS, 0] });
