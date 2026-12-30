/** The same world with another ball in it: only the definition in things.ts differs.
 * yarn tsx scripts/physics/ball-trial/others.ts */
import { log, table } from "node:console";

import { fly } from "./flight";
import { loadRapier } from "./hits";
import { PARK } from "./park";
import { BASEBALL, BOWLING_BALL, KICKBALL } from "./things";

const feet = (metres: number) => Math.round(metres * 3.28084);

const main = async () => {
  const R = await loadRapier();
  for (const [name, up, speed, spin] of [
    ["Fly", 30, 35, 150],
    ["Grounder", -5, 35, -60],
  ] as const) {
    log(`\n${name}: every ball leaves at ${speed} m/s and ${up} degrees`);
    const angle = (up * Math.PI) / 180;
    table(
      [BASEBALL, KICKBALL, BOWLING_BALL].map((ball) => {
        const start = performance.now();
        const path = fly(
          R,
          {
            ball,
            height: 0.9 + ball.radius,
            velocity: { x: 0, y: speed * Math.sin(angle), z: -speed * Math.cos(angle) },
            spin: { x: (spin * BASEBALL.radius) / ball.radius, y: 0, z: 0 },
          },
          PARK,
          { hz: 50, freeSpin: true, ground: "formulas" },
        );
        const ms = performance.now() - start;
        const top = Math.max(...path.points.map(([, , y]) => y));
        const [t, x, , z] = path.points.at(-1)!;
        return {
          ball: ball.name,
          "lands, ft": feet(Math.hypot(path.hops[0]!.x, path.hops[0]!.z)),
          "highest, ft": feet(top),
          hops: path.hops.length,
          "stops, ft": feet(Math.hypot(x, z)),
          seconds: Number(t.toFixed(1)),
          ms: Number(ms.toFixed(1)),
        };
      }),
    );
  }
};

void main();
