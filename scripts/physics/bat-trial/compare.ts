/** Today's bat on ball next to Rapier's, on the same swings. */
import R from "@dimforge/rapier3d-compat";
import { log } from "node:console";

import { blow } from "./blow";
import { type Hit, realSwings, today } from "./swings";

const main = async () => {
  await R.init();
  const { physics, swings } = await realSwings(Number(process.argv[2] ?? 3));
  const at = (list: number[], share: number) =>
    [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(share * list.length))] ??
    NaN;
  const speed = ({ velocity: { x, y, z } }: Hit) => Math.hypot(x, y, z);
  const angle = ({ velocity: { x, y, z } }: Hit) =>
    (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI;
  const spray = ({ velocity: { x, z } }: Hit) => (Math.atan2(x, -z) * 180) / Math.PI;
  const spin = ({ spin: { x, y, z } }: Hit) => Math.hypot(x, y, z);
  const row = (name: string, list: number[]) =>
    log(
      `  ${name.padEnd(16)}`,
      [0.05, 0.25, 0.5, 0.75, 0.95].map((s) => at(list, s).toFixed(2).padStart(8)).join(""),
    );

  const started = performance.now();
  const ours = swings.map((swing) => today(physics, swing));
  const each = (performance.now() - started) / swings.length;
  log(
    `${swings.length} swings, ${ours.filter(Boolean).length} touched today, ${each.toFixed(3)} ms each`,
  );
  /** Start both at the moment of touch that a sweep found, and step only the blow. */
  const placed = process.argv[4] !== "stepped";
  const fair = (hit: Hit) => Math.abs(spray(hit)) < 45 && speed(hit) > 25;
  for (const hz of (process.argv[3] ?? "10000,50000").split(",").map(Number)) {
    const from = performance.now();
    const theirs = swings.map((swing, i) => {
      const hit = ours[i];
      if (!placed) return blow(swing, hz);
      return hit
        ? blow(swing, hz, hit.after, Number(process.argv[5] ?? 30))
        : { hit: null, steps: 0 };
    });
    const ms = (performance.now() - from) / swings.length;
    const pairs = ours.flatMap((a, i) =>
      a && theirs[i]!.hit ? [[a, theirs[i]!.hit!] as const] : [],
    );
    const lost = ours.filter((a, i) => a && !theirs[i]!.hit).length;
    const extra = ours.filter((a, i) => !a && theirs[i]!.hit).length;
    const solid = pairs.filter(([a]) => fair(a));
    log(
      `\n${hz} steps a second: ${ms.toFixed(2)} ms a swing. Only today ${lost}, only Rapier ${extra}. ${solid.length} solid hits in front, Rapier minus today at 5, 25, 50, 75, 95 of 100:`,
    );
    row(
      "speed m/s",
      solid.map(([a, b]) => speed(b) - speed(a)),
    );
    row(
      "up, degrees",
      solid.map(([a, b]) => angle(b) - angle(a)),
    );
    row(
      "side, degrees",
      solid.map(([a, b]) => spray(b) - spray(a)),
    );
    row(
      "spin, rad/s",
      solid.map(([a, b]) => spin(b) - spin(a)),
    );
    row(
      "when, ms",
      solid.map(([a, b]) => 1000 * (b.after - a.after)),
    );
  }
};
void main();
