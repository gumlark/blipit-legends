import type { Catalog } from "../wanted";

export const CATALOG: Catalog = {
  /** An infielder takes a ground ball to first himself, without a throw. There is one or two a game. */
  "outs-at-his-own-bag": {
    from: "playEngineGame",
    weatherSeed: 11,
    // Retain the original games. In game 1 the pitcher now covers two of the outs.
    seeds: [1, 2, 3, 4, 9],
    wanted: (event) =>
      event.kind === "pitch" &&
      event.result === "ground_out" &&
      !!event.recorded?.steps.some(
        (step) => step.type === "out" && step.out.at === 1 && step.out.credit.length === 1,
      ),
    count: 6,
  },
};
