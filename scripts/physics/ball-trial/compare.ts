/** Today's ball against Rapier's, for every ball hit in some simulated games.
 * yarn tsx scripts/physics/ball-trial/compare.ts [games] */
import type { BallPath } from "@blipit/engine";
import { log, table } from "node:console";

import { spinningPath } from "../../../packages/engine/src/physics/spinningPath";
import { fly, type Path, type Settings } from "./flight";
import { hitOf, loadRapier } from "./hits";
import { realLaunches } from "./launches";
import { PARK } from "./park";

const weather = { wind: [0, 0] as const, celsius: PARK.celsius };
interface Measured {
  land: number;
  hang: number;
  stop: number;
  /** Seconds to reach 35 m from the plate, about where infielders stand. */
  reach: number;
}
const reachOf = (points: readonly (readonly [number, number])[]) =>
  points.find(([, far]) => far >= 35)?.[0] ?? NaN;
const ofOurs = (path: BallPath, origin: readonly [number, number]): Measured => {
  const far = path.points.map(
    ([t, x, , z]) => [t / 50, Math.hypot(x - origin[0], z - origin[1])] as const,
  );
  const land = far.find(([t]) => t * 50 >= path.lands - 1e-6)!;
  return { land: land[1], hang: land[0], stop: far.at(-1)![1], reach: reachOf(far) };
};
const ofRapier = (path: Path): Measured => {
  const far = path.points.map(([t, x, , z]) => [t, Math.hypot(x, z)] as const);
  const [hop] = path.hops;
  return {
    land: hop ? Math.hypot(hop.x, hop.z) : NaN,
    hang: hop?.time ?? NaN,
    stop: far.at(-1)![1],
    reach: reachOf(far),
  };
};
const kindOf = (angle: number) =>
  angle < 10 ? "ground" : angle < 25 ? "line" : angle < 50 ? "fly" : "pop";
const quantile = (values: number[], part: number) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor((sorted.length - 1) * part)]! : NaN;
};

const variants: Record<string, Settings> = {
  "50 a second": { hz: 50, freeSpin: true, ground: "formulas" },
  "100 a second": { hz: 100, freeSpin: true, ground: "formulas" },
  "200 a second": { hz: 200, freeSpin: true, ground: "formulas" },
  "800 a second": { hz: 800, freeSpin: true, ground: "formulas" },
  "100, numbers only, damping 0.6": { hz: 100, freeSpin: true, ground: "numbers", damping: 0.6 },
};

const main = async () => {
  const R = await loadRapier();
  const launches = await realLaunches(Number(process.argv[2] ?? 10));
  const today = performance.now();
  const ours = launches.map((launch) => ({ launch, path: spinningPath(launch, 0, weather, 50) }));
  log(
    `${launches.length} balls, today's code ${((performance.now() - today) / launches.length).toFixed(2)} ms each`,
  );
  // A ball that meets a wall or leaves play goes its own way after that, so those are counted apart.
  // The wall counts as a landing in today's path, so there a landing can be above the ground.
  const free = ours.filter(
    ({ path }) =>
      !path.leaves && !path.points.some(([tick, , up]) => tick === path.lands && up > 0.05),
  );
  for (const [name, settings] of Object.entries(variants)) {
    for (const { launch } of free.slice(0, 20)) fly(R, hitOf(launch), PARK, settings);
    const start = performance.now();
    const paths = free.map(({ launch }) => fly(R, hitOf(launch), PARK, settings));
    const each = (performance.now() - start) / free.length;
    const rows: Record<string, Record<string, string | number>> = {};
    for (const kind of ["ground", "line", "fly", "pop"]) {
      const off = {
        land: [] as number[],
        hang: [] as number[],
        stop: [] as number[],
        reach: [] as number[],
      };
      free.forEach(({ launch, path }, i) => {
        if (kindOf(launch.angle) !== kind) return;
        const [a, b] = [
          ofOurs(path, [launch.origin?.[0] ?? 0, launch.origin?.[2] ?? 0]),
          ofRapier(paths[i]!),
        ];
        for (const key of ["land", "hang", "stop", "reach"] as const)
          off[key].push(b[key] - a[key]);
      });
      const show = (values: number[], digits: number) =>
        `${quantile(values, 0.5).toFixed(digits)} (${quantile(values, 0.05).toFixed(digits)} to ${quantile(values, 0.95).toFixed(digits)})`;
      rows[kind] = {
        balls: off.land.length,
        "landing, m": show(off.land, 2),
        "hang, s": show(off.hang, 3),
        "reach 35 m, s": show(off.reach, 3),
        "stop, m": show(off.stop, 1),
      };
    }
    log(`\n${name}: ${each.toFixed(1)} ms a ball. Rapier minus today, median (5% to 95%)`);
    table(rows);
  }
};

void main();
