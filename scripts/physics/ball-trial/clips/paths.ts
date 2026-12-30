/** Picks typical balls from simulated games and writes both paths of each, for film.mjs.
 * yarn tsx scripts/physics/ball-trial/clips/paths.ts <file.json> */
import type { BallPath, Launch } from "@blipit/engine";
import { log } from "node:console";
import { writeFileSync } from "node:fs";

import { spinningPath } from "../../../../packages/engine/src/physics/spinningPath";
import { fly } from "../flight";
import { hitOf, loadRapier } from "../hits";
import { realLaunches } from "../launches";
import { PARK } from "../park";

const main = async () => {
  const R = await loadRapier();
  const settings = { hz: 50, freeSpin: true, ground: "formulas" } as const;
  const weather = { wind: [0, 0] as const, celsius: PARK.celsius };
  const balls = (await realLaunches(8))
    .filter(({ spray }) => Math.abs(spray) < 40)
    .map((launch) => {
      const today: BallPath = spinningPath(launch, 0, weather, 50);
      const rapier = fly(R, hitOf(launch), PARK, settings);
      const end = today.points.at(-1)!;
      const [ex, ez] = [rapier.points.at(-1)![1], rapier.points.at(-1)![3]];
      return { launch, today, rapier, apart: Math.hypot(end[1] - ex, end[3] - ez) };
    });
  /** How far it came back toward the plate after its farthest point. */
  const back = ({ rapier: { points } }: (typeof balls)[number]) => {
    const far = points.map(([, x, , z]) => Math.hypot(x, z));
    return Math.max(...far) - far.at(-1)!;
  };
  const inPlay = balls.filter(({ today }) => !today.leaves);
  const free = inPlay.filter((ball) => back(ball) < 1);
  /** The one in the middle of a group: neither the best match nor the worst. */
  const usual = (group: typeof balls, part = 0.5) =>
    group.sort((a, b) => a.apart - b.apart)[Math.floor((group.length - 1) * part)]!;
  const between = (low: number, high: number, slow = 0, fast = 99) =>
    free.filter(
      ({ launch: { angle, speed } }: { launch: Launch }) =>
        angle >= low && angle < high && speed >= slow && speed < fast,
    );
  const picked = {
    "Ground ball": usual(between(-15, 0, 32, 42)),
    "Ground ball, among the biggest differences": usual(between(-15, 5, 35), 0.95),
    "Line drive": usual(between(12, 20, 38)),
    "Fly ball": usual(between(28, 42, 34, 40)),
    "Pop-up": usual(between(52, 75)),
    "Off the wall": usual(inPlay.filter((ball) => back(ball) > 3)),
  };
  const out = Object.entries(picked).map(([name, { launch, today, rapier, apart }]) => {
    log(name, launch.speed.toFixed(1), launch.angle.toFixed(1), apart.toFixed(1));
    return {
      name,
      mph: Math.round(launch.speed * 2.23694),
      angle: Math.round(launch.angle),
      today: today.points.map(([tick, ...at]) => [tick / 50, ...at]),
      rapier: rapier.points.map(([t, x, y, z]) => [
        t,
        x + (launch.origin?.[0] ?? 0),
        y,
        z + (launch.origin?.[2] ?? 0),
      ]),
    };
  });
  writeFileSync(process.argv[2]!, JSON.stringify(out));
};

void main();
