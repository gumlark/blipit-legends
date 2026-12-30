/**
 * How far a pitch goes astray when he aims or times it a little differently.
 *
 *   node misses.mjs <recorded.json> <sequence> <fastball|curveball> <learned.json>
 */
import { readFileSync } from "node:fs";

import { layoutOf, LEARNED, partsOf, readAim, throwBall } from "./throw.mjs";

const [, , file, seq, kind, learned] = process.argv;
const aim = readAim(JSON.parse(readFileSync(file))[seq]);
const x = Float64Array.from(JSON.parse(readFileSync(learned)).best);
/** Knots of one learned row: how many depends on when it was learned. */
const [moving] = partsOf(x);
const [rows, { length: each }] = layoutOf(moving);
const base = throwBall(aim, { x, kind });
/** Metres off at the front of the plate, without the pull of air, which both share. */
const plate = (r) => {
  const t = (18.44 - 0.43 - r.at[2]) / r.v[2];
  return [r.at[0] + r.v[0] * t, r.at[1] + r.v[1] * t - 4.905 * t * t];
};
const [bx, by] = plate(base);
const say = (what, r) => {
  const [px, py] = plate(r);
  const cm = (v) => (v * 100).toFixed(0);
  console.log(
    what.padEnd(30),
    `${r.mph.toFixed(1)} mph, ${r.rpm.toFixed(0)} rpm, ${cm(px - bx)} cm across, ${cm(py - by)} cm up`,
  );
};
say(`${kind} as learned`, base);
for (const ms of [-1, -0.5, 0.5, 1])
  say(
    `fingers ${ms} ms later`,
    throwBall(aim, {
      x: x.map((v, i) => (i === moving.length - 6 ? v + ms / 10 : v)),
      kind,
    }),
  );
for (const [n, [name, range]] of LEARNED.slice(0, rows).entries())
  say(
    `${name} 1 degree more`,
    throwBall(aim, {
      x: x.map((v, i) => (Math.floor(i / each) === n ? v + Math.PI / 180 / range : v)),
      kind,
    }),
  );
