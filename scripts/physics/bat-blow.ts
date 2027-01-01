/**
 * The blow of bat on ball, by Rapier and by our own formula of a free bat, for the same meetings in
 * simulated games. Then the same games with each. `yarn tsx scripts/physics/bat-blow.ts [games] [first seed]`
 */
import type { BatPhysics } from "@blipit/engine";
import { SeasonTally, testSetup } from "@blipit/engine/testing";
import { log } from "node:console";

import {
  add,
  BARREL,
  BAT,
  cross,
  dot,
  launched,
  RADIUS,
  rebound,
  scale,
  WOOD,
} from "../../packages/engine/src/physics/impact";
import { loadGamePhysics } from "../../src/features/gameplay/engineAdapter/physics";

type Strike = NonNullable<BatPhysics["strike"]>;

interface Difference {
  speed: number;
  angle: number;
  spray: number;
  spin: number;
}

const alongOf = ({ pose }: Parameters<Strike>[2]) => {
  const { x, y, z, w } = pose.turn;
  return { x: 2 * (x * y - z * w), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + x * w) };
};
/** Metres from the knob to where the ball's middle is, along the bat. */
const spotOf = ([, met, bat]: Parameters<Strike>) =>
  dot(add(met.position, bat.pose.position, -1), alongOf(bat)) + BAT.balance;

/** What `rebound` makes of a meeting that was described for Rapier. */
const byFormula = (...[, met, bat]: Parameters<Strike>) => {
  const along = alongOf(bat);
  const middle = bat.pose.position;
  const at = dot(add(met.position, middle, -1), along);
  const wide = add(add(met.position, middle, -1), along, -at);
  const normal = scale(wide, 1 / Math.sqrt(dot(wide, wide)));
  const point = add(met.position, normal, -RADIUS);
  const surfaceVelocity = add(bat.velocity, cross(bat.spin, add(point, middle, -1)));
  const spot = at + BAT.balance;
  const radius = WOOD.find(([from]) => spot >= from)?.[2] ?? WOOD[2][2];
  return rebound(met, { status: "hit", time: 0, point, normal, surfaceVelocity }, spot, radius);
};

const at = (list: number[], share: number) =>
  [...list].sort((a, b) => a - b)[Math.floor(share * list.length)] ?? NaN;
const row = (name: string, list: number[]) =>
  log(name.padEnd(14), [0.05, 0.5, 0.95].map((s) => at(list, s).toFixed(2).padStart(9)).join(""));

const main = async () => {
  const games = Number(process.argv[2] ?? 20);
  const first = Number(process.argv[3] ?? 9001);
  const physics = await loadGamePhysics();
  const pairs: Difference[] = [];
  const tip: Difference[] = [];
  let [blows, none, spent] = [0, 0, 0];
  const strike: Strike = (...meeting) => {
    const from = performance.now();
    const left = physics.strike!(...meeting);
    spent += performance.now() - from;
    blows++;
    const book = byFormula(...meeting);
    if (!left || !book) {
      if (!left !== !book) none++;
      return left;
    }
    const ours = launched(left.velocity, left.spin);
    const size = (spin: readonly number[] = []) => Math.hypot(...spin);
    if (Math.abs(book.spray) < 45 || Math.abs(ours.spray) < 45)
      (spotOf(meeting) > BAT.length - BARREL ? tip : pairs).push({
        speed: ours.speed - book.speed,
        angle: ours.angle - book.angle,
        spray: ours.spray - book.spray,
        spin: size(ours.spin) - size(book.spin),
      });
    return left;
  };
  const play = (port: BatPhysics) => {
    const tally = new SeasonTally();
    const from = performance.now();
    for (let seed = first; seed < first + games; seed++) tally.play(testSetup(seed), port);
    return { tally, ms: (performance.now() - from) / games };
  };
  const rapier = play({ ...physics, strike });
  const formula = play({ ...physics, strike: undefined });
  log(`${blows} blows, ${(spent / blows).toFixed(2)} ms each; ${none} that only one of them has.`);
  const report = (name: string, list: Difference[]) => {
    log(`${list.length} hits to the front ${name}, Rapier minus formula at 5, 50 and 95 of 100:`);
    row(
      "speed, m/s",
      list.map(({ speed }) => speed),
    );
    row(
      "up, degrees",
      list.map(({ angle }) => angle),
    );
    row(
      "side, degrees",
      list.map(({ spray }) => spray),
    );
    row(
      "spin, rad/s",
      list.map(({ spin }) => spin),
    );
  };
  report("off the wood's side", pairs);
  // The formula takes a push straight across the bat, which one on the round tip isn't.
  report("off its round tip", tip);
  log(`A game: ${rapier.ms.toFixed(0)} ms with Rapier's blow, ${formula.ms.toFixed(0)} without.`);
  log(JSON.stringify({ rapier: rapier.tally, formula: formula.tally }));
};
void main();
