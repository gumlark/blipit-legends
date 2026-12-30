/**
 * What a filmed pitch asks of the arm, from the motion alone: joint speeds, and the load that bone
 * and ligament of the elbow carry sideways.
 *
 *   node numbers.mjs <frames.json> [kilograms]
 */
import { readFileSync } from "node:fs";

import { V } from "./throw.mjs";

const { add, cross, dot, len, mul, sub, unit } = V;
const { kind, gone, result, frames } = JSON.parse(readFileSync(process.argv[2]));
const kg = Number(process.argv[3] ?? 95);
const dt = frames[1].t - frames[0].t;
/** Half the length of the parabola that is laid through the places: 4 ms smooths Rapier's jitter. */
const W = Math.round(0.004 / dt);
const fit = (of, i) => {
  let [a, b, c, d] = [[0, 0, 0], [0, 0, 0], 0, 0];
  const n = 2 * W + 1;
  const s2 = (n * (n * n - 1)) / 12;
  const mean = s2 / n;
  for (let k = -W; k <= W; k += 1) {
    const p = of(frames[i + k]);
    a = add(a, p, k);
    c += k * k;
    b = add(b, p, k * k - mean);
    d += (k * k - mean) ** 2;
  }
  return { v: mul(a, 1 / c / dt), a: mul(b, 2 / d / dt / dt) };
};
const along = (k) => (f) => add(mul(f.bones.elbow, 1 - k), f.bones.wrist, k);
const palmMiddle = (f) => mul(add(f.bones.wrist, f.bones.middle[0]), 0.5);
const parts = [
  [along(0.457 - 0.27), (kg * 0.0162) / 2],
  [along(0.457 + 0.27), (kg * 0.0162) / 2],
  [palmMiddle, kg * 0.0043],
  [(f) => f.bones.middle[1], kg * 0.00165],
  [(f) => f.ball.at, 0.1453, true],
];
const most = { varus: 0, turnIn: 0, extends: 0, hand: 0 };
const when = {};
const best = (n, v, t) => {
  if (v > most[n]) {
    most[n] = v;
    when[n] = Math.round((t - gone) * 1000);
  }
};
let laid = null;
const turnOf = (f) => {
  const a = unit(sub(f.bones.elbow, f.bones.shoulder));
  const flat = (v) => unit(sub(v, mul(a, dot(v, a))));
  const up = flat(sub(f.bones.neck, f.bones.waist));
  const fore = flat(sub(f.bones.wrist, f.bones.elbow));
  return Math.atan2(dot(cross(up, fore), a), dot(up, fore));
};
for (let i = W; i < frames.length - W; i += 1) {
  const f = frames[i];
  if (f.t > gone || f.t < gone - 0.15) continue;
  const u = unit(sub(f.bones.elbow, f.bones.shoulder));
  const w = unit(sub(f.bones.wrist, f.bones.elbow));
  const side = cross(unit(cross(u, w)), w);
  let load = [0, 0, 0];
  for (const [of, m, ball] of parts) {
    if (ball && f.t > gone - 0.004) continue;
    load = add(load, cross(sub(of(f), f.bones.elbow), sub(fit(of, i).a, [0, -9.81, 0])), m);
  }
  best("varus", Math.abs(dot(load, side)), f.t);
  const spin = (turnOf(frames[i + W]) - turnOf(frames[i - W])) / (2 * W * dt);
  if (Math.abs(spin) < 300) best("turnIn", (Math.abs(spin) * 180) / Math.PI, f.t);
  best(
    "extends",
    (((frames[i - W].bent - frames[i + W].bent) / (2 * W * dt)) * 180) / Math.PI,
    f.t,
  );
  best("hand", len(fit((g) => g.bones.wrist, i).v), f.t);
  laid = Math.max(laid ?? -9, turnOf(f));
}
const spinAt = (ms) => {
  const f = frames.find((g) => g.t >= gone - ms / 1000);
  return Math.round(len(f.ball.spin) * 9.549);
};
console.log(
  JSON.stringify({
    kind,
    mph: +result.mph.toFixed(1),
    rpm: Math.round(result.rpm),
    at: result.at.map((v) => +v.toFixed(2)),
    v: result.v.map((v) => +v.toFixed(1)),
    spin: result.spin.map(Math.round),
    most: Object.fromEntries(Object.entries(most).map(([k, v]) => [k, Math.round(v)])),
    when,
    spinBefore: {
      "30ms": spinAt(30),
      "20ms": spinAt(20),
      "10ms": spinAt(10),
      "5ms": spinAt(5),
      "2ms": spinAt(2),
    },
    bentAtRelease: Math.round((frames.find((g) => g.t >= gone).bent * 180) / Math.PI),
    peak: result.peak,
  }),
);

// How far spin alone bends the flight to the front of the plate, with the usual fit for lift by spin
// (Cl = S / (0.4 + 2.32 S)) and air at sea level.
const flown = (18.44 - 0.43 - result.at[2]) / (result.v[2] * 0.95);
const speed = len(result.v) * 0.95;
const turned = cross(result.spin, unit(result.v));
const share = (0.0366 * len(turned)) / speed;
const lift =
  (0.5 * 1.2 * Math.PI * 0.0366 ** 2 * (share / (0.4 + 2.32 * share)) * speed ** 2) / 0.1453;
const bent = mul(unit(turned), 0.5 * lift * flown * flown * 100);
console.log(`spin moves it ${bent[0].toFixed(0)} cm across and ${bent[1].toFixed(0)} cm up`);
