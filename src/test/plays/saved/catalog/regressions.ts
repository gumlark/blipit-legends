import type { Catalog } from "../wanted";
import { ending } from "../wanted";

/** Plays of the 3D package's checks that keep reported faults away. */
export const CATALOG: Catalog = {
  walks: { from: "playGame", seeds: [42, 43, 44], wanted: ending("walk"), count: 3, leadUp: 1 },
  "dropped-catches": {
    from: "playEngineGame",
    weatherSeed: 43,
    seeds: [1, 2, 3, 20, 22],
    wanted: (event) => {
      if (event.kind !== "pitch") return false;
      const up = event.recorded?.steps.find(
        (step) => step.type === "fielded" || step.type === "misplayed",
      );
      return up?.type === "misplayed" && up.how === "drop" && !up.untouched && !up.skid;
    },
    count: 3,
  },
};
