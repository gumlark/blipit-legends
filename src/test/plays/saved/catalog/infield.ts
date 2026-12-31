import type { Catalog } from "../wanted";

export const CATALOG: Catalog = {
  /** An infielder takes a ground ball to first himself, without a throw. There is one or two a game. */
  "outs-at-his-own-bag": {
    from: "playEngineGame",
    weatherSeed: 11,
    seeds: [1, 2, 3, 4],
    wanted: (event) =>
      event.kind === "pitch" &&
      event.result === "ground_out" &&
      !!event.recorded?.steps.some(
        (step) => step.type === "out" && step.out.at === 1 && step.out.credit.length === 1,
      ),
    count: 6,
  },
};
