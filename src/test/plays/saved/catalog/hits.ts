import type { Catalog } from "../wanted";
import { ending } from "../wanted";

const from = "playGame";

export const CATALOG: Catalog = {
  "home-runs": {
    from,
    seeds: [11, 12, 13, 14, 15],
    wanted: ending("homerun"),
    count: 5,
    leadUp: 2,
  },
  singles: { from, seeds: [11, 12], wanted: ending("single"), count: 4 },
  doubles: { from, seeds: [11, 12, 13], wanted: ending("double"), count: 4 },
};
