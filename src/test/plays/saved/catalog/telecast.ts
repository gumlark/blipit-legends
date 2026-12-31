import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { battedBallOf } from "@feat/gameplay/context/playEvents";

import type { Catalog } from "../wanted";

const from = "playGame";

/** Somebody left their feet for the ball, and got an out with it or not. */
const dive =
  (out: boolean) =>
  (event: PlayEvent): boolean =>
    event.kind === "pitch" &&
    event.result !== null &&
    !event.endsGame &&
    event.outs > 0 === out &&
    battedBallOf(event)?.effort === "dive";

export const CATALOG: Catalog = {
  "dives-for-outs": { from, seeds: [17, 18, 19, 23, 27, 28, 32], wanted: dive(true), count: 10 },
  "dives-in-vain": { from, seeds: [1, 4], wanted: dive(false), count: 2 },
};
