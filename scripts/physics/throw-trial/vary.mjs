/**
 * The same learned pitch by other hands: the fingers lie a few millimetres elsewhere and press a
 * little more or less, everything else stays. Keeps the ones that are still a good pitch and picks
 * some that differ most, so that not everybody's fastball spins alike.
 *
 *   node vary.mjs <recorded.json> <sequence> <pitch> <learned.json> <out.json> [how many] [tries] [seed]
 */
import { readFileSync, writeFileSync } from "node:fs";

import { heightAtPlate, seenFrom } from "./plate.mjs";
import { partsOf, readAim, throwBall } from "./throw.mjs";

const [, , file, seq, kind, learned, out, many = "4", tries = "60", seed = "1"] = process.argv;
const aim = readAim(JSON.parse(readFileSync(file))[seq], { lean: Number(process.env.LEAN ?? 0) });
const best = JSON.parse(readFileSync(learned)).best;

let s = Number(seed) * 7919;
const rand = () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const normal = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

/** How far a hand's grip lies from the learned one: about 2 mm a finger. */
const APART = 0.45;
const moves = partsOf(best)[0].length;
const other = () => best.map((v, i) => (i < moves ? v : v + normal() * APART));
/** Turns a minute, and how much of the spin moves the ball up and to his arm side, at `mph`. */
const seen = (r) => {
  const [right, over] = seenFrom(r.spin, r.v);
  const quick = 94.7 / r.mph;
  return {
    rpm: r.rpm * quick,
    up: -right * quick * 9.5493,
    side: -over * quick * 9.5493,
  };
};
const thrown = (x) => {
  const [r, finer] = [5000, 6500].map((hz) =>
    throwBall(aim, { x, kind, hz, until: 0.055, follow: 0.035 }),
  );
  return { x, r, finer, is: seen(r), high: heightAtPlate(r) };
};
const own = thrown(best);
const gap = (a, b) =>
  Math.hypot(a.is.up - b.is.up, a.is.side - b.is.side, (a.is.rpm - b.is.rpm) / 2);
const good = ({ r, finer, is, high }) =>
  r.gone !== null &&
  !r.held &&
  r.farthest < Math.max(1, own.r.farthest) + 0.01 &&
  Math.abs(r.mph / own.r.mph - 1) < 0.03 &&
  // He aims by bending, and a hand that throws much higher or lower would bend him too far.
  Math.abs(high - own.high) < 0.45 &&
  Math.abs(finer.rpm / r.rpm - 1) < 0.05 &&
  r.sideways < own.r.sideways * 1.06 &&
  Math.abs(is.rpm / own.is.rpm - 1) < 0.14 &&
  // Another hand's slider is still a slider.
  Math.hypot(is.up - own.is.up, is.side - own.is.side) < 650;
const kept = [];
for (let i = 0; i < Number(tries); i += 1) {
  try {
    const one = thrown(other());
    if (good(one)) kept.push(one);
  } catch {
    /* Dropped the ball. */
  }
}
const picked = [own];
while (picked.length <= Number(many) && kept.length > 0) {
  const near = (one) => Math.min(...picked.map((p) => gap(p, one)));
  kept.sort((a, b) => near(b) - near(a));
  picked.push(kept.shift());
}
writeFileSync(out, JSON.stringify(picked.map(({ x, r }) => ({ best: Array.from(x), result: r }))));
console.log(kind, "kept", kept.length + picked.length - 1, "of", tries);
for (const { r, is } of picked)
  console.log(
    r.mph.toFixed(1), "mph", r.rpm.toFixed(0), "rpm, moves it up", is.up.toFixed(0), "to his arm side", is.side.toFixed(0), "reach", r.farthest.toFixed(2), "elbow", r.sideways.toFixed(0)); // prettier-ignore
