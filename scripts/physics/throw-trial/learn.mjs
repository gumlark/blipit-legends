/**
 * Teaches one pitcher one pitch: tries small changes to timing and effort, keeps what throws the ball
 * better, and tries again (CMA-ES). Done once; a pitch in a game only needs the outcome.
 *
 *   node learn.mjs <recorded.json> <sequence> <fastball|curveball> <out.json> [seconds] [seed]
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

import { heightAtPlate, seenFrom } from "./plate.mjs";
import {
  inFull,
  KNOTS,
  layoutOf,
  partsOf,
  Q,
  REACH,
  readAim,
  SIZE,
  throwBall,
  V,
} from "./throw.mjs";

const { len, sub, unit } = V;
const [, , file, seq, kind, out, seconds = "60", seed = "1"] = isMainThread
  ? process.argv
  : [0, 0, ...workerData];
const recorded = JSON.parse(readFileSync(file))[seq];
const lean = Number(process.env.LEAN ?? 0);
const aim = readAim(recorded, { lean });
/**
 * What a major league right-hander's pitch spins like: miles an hour and, at that speed, turns a minute, the share of it that moves the
 * ball (the rest turns about the line of flight, like a bullet), and which way it moves it, up and to
 * his glove side. Sources are in the plan.
 */
const MAJORS = {
  fastball: [94.7, 2307, 0.9, 15.7, -7.5],
  sinker: [93.8, 2211, 0.89, 8.3, -15.2],
  cutter: [89.9, 2387, 0.49, 8, 2.5],
  slider: [85.6, 2411, 0.36, 1.5, 4.5],
  curveball: [79.6, 2531, 0.69, -10, 9],
  changeup: [85.7, 1768, 0.89, 6, -14],
  splitter: [86.5, 1359, 0.75, 2.9, -11.3],
};
const [mph, rpm, share, up, glove] = MAJORS[kind];
const all = (rpm * 2 * Math.PI) / 60;
const drift = Q.turn(Q.about([0, 0, 1], -lean), unit([-up, glove, 0]));
export const target = {
  v: V.mul(recorded.v, process.env.MPH ? Number(process.env.MPH) / 2.23694 / len(recorded.v) : 1),
  // Seen along the flight. The hand comes from another side in another slot, and the axis goes along.
  across: V.mul(drift, all * share),
  along: all * Math.sqrt(1 - share * share),
  all,
  at: [recorded.release[0], recorded.release[1], recorded.release[2] + 18.44],
};
/** Where this slot's fastball leaves the hand, from the file it was learned in: `FASTBALL`. */
const fastball = process.env.FASTBALL
  ? JSON.parse(readFileSync(process.env.FASTBALL)).result.at
  : null;
/** The middle of the strike zone of a batter 183 cm tall. */
const MIDDLE = 0.74;

/** Steps a second: one length to find the way quickly, two at the end. */
const LENGTHS = (process.env.STEPS ?? "4000,6500").split(",").map(Number);
const SPIN = Number(process.env.SPIN ?? 150);

export const judge = (r) => {
  if (!r.v.every(Number.isFinite)) return 1e3;
  const speed = len(target.v);
  const wrongWay = (len(sub(r.v, target.v)) / speed) ** 2 * 100;
  // A miss in speed counts evenly to the end: squared, the last few miles an hour cost next to nothing.
  const slow = Math.max(0, speed - len(r.v)) * 1.5;
  // A breaking ball is its spin: which way it turns matters as much as how fast it comes.
  // Thrown a little faster or slower the same way, spin and speed grow alike.
  const quick = Math.max(0.7, (len(r.v) * 2.23694) / mph);
  const [right, over, along] = seenFrom(r.spin, r.v).map((s) => s / quick);
  const spin =
    (((right - target.across[0]) ** 2 +
      (over - target.across[1]) ** 2 +
      0.25 * (along - target.along) ** 2) /
      target.all ** 2) *
    SPIN;
  // From another slot the ball leaves higher or lower and more or less to the side. There the place is
  // that of the slot's fastball, once it is known: pitches that leave from elsewhere give themselves
  // away. Big leaguers let all of theirs go within a few inches.
  const miss = sub(r.at, fastball ?? target.at);
  const place = fastball
    ? (Math.max(0, len(miss) - 0.06) / 0.1) ** 2 * 3
    : (len(lean ? [0, 0, miss[2]] : miss) / 0.3) ** 2 * 2;
  const early = r.gone === null ? 0 : Math.max(0, -0.012 - r.gone) * 600;
  const never = r.held ? 25 : 0;
  // An elbow straightens at about 2,300 degrees a second in good pitchers, not at 3,600.
  const wild = (Math.max(0, r.rates["elbow straightens"] - 43) / 10) ** 2 * 2.5;
  // The shoulder of a good pitcher turns in at about 7,500 degrees a second. Less is a lazy whip.
  const lazy = (Math.max(0, 125 - r.rates["shoulder turns in"]) / 125) ** 2;
  // About 25 degrees are left in a good pitcher's elbow at the release.
  const folded = (Math.max(0, r.bent - 0.45) / 0.35) ** 2 * 3;
  // Pitchers of 85 mph loaded the elbow with 64 to 73 newton metres sideways, the strongest about
  // 110. It grows about with the square of the speed.
  const strained = (Math.max(0, r.sideways - 85 * (speed / 40.7) ** 2) / 20) ** 2 * 2;
  // Nobody's hand goes farther than bone and ligament let it, thrown or followed through.
  const past =
    (Math.max(0, r.farthest - 0.98) / 0.1) ** 2 * 5 +
    (Math.max(0, r.laidBack - REACH.shoulder.back) / 0.06) ** 2 * 3;
  // The quickest wrists of good pitchers bend at 2,600 to 3,000 degrees a second.
  const flung = (Math.max(0, r.rates["wrist bends"] - 55) / 15) ** 2 * 2;
  // A degree or two of bending over the front foot puts right what is left of this.
  const high = Math.min(30, ((heightAtPlate(r) - MIDDLE) / 0.5) ** 2 * 1.5);
  return (
    high +
    Math.min(past, 40) +
    flung +
    strained +
    folded +
    wild +
    lazy +
    slow +
    wrongWay +
    Math.min(spin, SPIN) +
    Math.min(place, 40) +
    early +
    never
  );
};

if (!isMainThread) {
  parentPort.on("message", ({ i, x }) => {
    let cost = 1e3;
    let r = null;
    try {
      // Two lengths of step, so that he can't live off the rounding of one.
      const tries = LENGTHS.map((hz) =>
        throwBall(aim, { x, kind, hz, until: 0.055, follow: 0.035 }),
      );
      [r] = tries;
      let much = 0;
      for (const v of x) much += Math.max(0, Math.abs(v) - 1) ** 2 + 0.004 * v * v;
      cost = tries.reduce((sum, r) => sum + judge(r), 0) / tries.length + much;
    } catch {
      /* A body that flies apart is a bad pitch. */
    }
    parentPort.postMessage({ i, cost, r });
  });
} else {
  let s = Number(seed) * 7919;
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const before = existsSync(out) ? JSON.parse(readFileSync(out)) : null;
  // Somebody who learned without a shoulder blade that moves goes on without it.
  const N = before?.x && layoutOf(partsOf(before.x)[0])[1] === KNOTS ? before.x.length : SIZE;
  const workers = Array.from(
    { length: Number(process.env.WORKERS ?? 4) },
    () => new Worker(fileURLToPath(import.meta.url), { workerData: process.argv.slice(2) }),
  );
  const measure = (xs) =>
    new Promise((done) => {
      const got = [];
      let next = 0;
      let left = xs.length;
      const give = (w) => {
        if (next < xs.length) {
          w.postMessage({ i: next, x: xs[next] });
          next += 1;
        }
      };
      for (const w of workers) {
        w.removeAllListeners("message");
        w.on("message", (m) => {
          got[m.i] = m;
          left -= 1;
          if (left === 0) done(got);
          else give(w);
        });
        give(w);
      }
    });
  const many = 24;
  const mu = many / 2;
  const weight = Array.from({ length: mu }, (_, i) => Math.log(mu + 0.5) - Math.log(i + 1));
  const sum = weight.reduce((a, b) => a + b);
  weight.forEach((w, i) => {
    weight[i] = w / sum;
  });
  const mueff = 1 / weight.reduce((a, w) => a + w * w, 0);
  const cs = (mueff + 2) / (N + mueff + 5);
  const ds = 1 + cs + 2 * Math.max(0, Math.sqrt((mueff - 1) / (N + 1)) - 1);
  const cc = (4 + mueff / N) / (N + 4 + (2 * mueff) / N);
  // Low-memory version of the full matrix: Cholesky factor kept up to date with rank-one changes.
  const c1 = 2 / ((N + 1.3) ** 2 + mueff);
  const cmu = Math.min(1 - c1, (2 * (mueff - 2 + 1 / mueff)) / ((N + 2) ** 2 + mueff));
  const chi = Math.sqrt(N) * (1 - 1 / (4 * N) + 1 / (21 * N * N));
  let mean = Float64Array.from(
    before?.x ? (before.x.length === N ? before.x : inFull(before.x)) : new Array(N).fill(0),
  );
  let step = before?.step ?? 0.25;
  // What was learned about directions only fits the same numbers.
  let L =
    (before?.L?.length === N ? before.L.map((r) => Float64Array.from(r)) : null) ??
    Array.from({ length: N }, (_, i) => {
      const r = new Float64Array(N);
      r[i] = 1;
      return r;
    });
  let ps = new Float64Array(N);
  let pc = new Float64Array(N);
  let best =
    before?.cost === undefined ? { cost: Infinity } : { cost: before.cost, x: before.best };
  const until = Date.now() + Number(seconds) * 1000;
  const change = (v, beta) => {
    const w = Float64Array.from(v);
    let b = 1;
    for (let j = 0; j < N; j += 1) {
      const d = L[j][j];
      const r2 = d * d + (beta / b) * w[j] * w[j];
      const r = Math.sqrt(Math.max(r2, 1e-20));
      const g = d * d * b + beta * w[j] * w[j];
      for (let k = j + 1; k < N; k += 1) {
        w[k] -= (w[j] / d) * L[k][j];
        L[k][j] = (r / d) * L[k][j] + ((r * beta * w[j]) / g) * w[k];
      }
      b += (beta * w[j] * w[j]) / (d * d);
      L[j][j] = r;
    }
  };
  let round = before?.round ?? 0;
  const save = () =>
    writeFileSync(
      out,
      JSON.stringify({
        cost: best.cost,
        best: best.x,
        x: [...mean],
        step,
        L: L.map((r) => [...r]),
        round,
        result: best.r,
      }),
    );
  while (Date.now() < until) {
    round += 1;
    const zs = Array.from({ length: many }, () => Float64Array.from({ length: N }, normal));
    const ys = zs.map((z) =>
      Float64Array.from({ length: N }, (_, i) => {
        let v = 0;
        for (let j = 0; j <= i; j += 1) v += L[i][j] * z[j];
        return v;
      }),
    );
    const xs = ys.map((y) => y.map((v, i) => mean[i] + step * v));
    const got = await measure(xs);
    const order = got.map((g) => g.i).sort((a, b) => got[a].cost - got[b].cost);
    if (got[order[0]].cost < best.cost)
      best = { cost: got[order[0]].cost, x: [...xs[order[0]]], r: got[order[0]].r };
    const yw = new Float64Array(N);
    const zw = new Float64Array(N);
    for (let k = 0; k < mu; k += 1)
      for (let i = 0; i < N; i += 1) {
        yw[i] += weight[k] * ys[order[k]][i];
        zw[i] += weight[k] * zs[order[k]][i];
      }
    let size = 0;
    for (let i = 0; i < N; i += 1) {
      mean[i] += step * yw[i];
      ps[i] = (1 - cs) * ps[i] + Math.sqrt(cs * (2 - cs) * mueff) * zw[i];
      size += ps[i] ** 2;
    }
    size = Math.sqrt(size);
    const steady = size / chi < 1.4 + 2 / (N + 1) ? 1 : 0;
    for (let i = 0; i < N; i += 1)
      pc[i] = (1 - cc) * pc[i] + steady * Math.sqrt(cc * (2 - cc) * mueff) * yw[i];
    const keep = Math.sqrt(1 - c1 - cmu);
    for (const r of L) for (let j = 0; j < N; j += 1) r[j] *= keep;
    change(pc, c1);
    for (let k = 0; k < mu; k += 1) change(ys[order[k]], cmu * weight[k]);
    step *= Math.exp((cs / ds) * (size / chi - 1));
    if (round % 20 === 0) save();
    if (round % 20 === 0 && best.r)
      console.log(
        round,
        "cost",
        best.cost.toFixed(1),
        "median",
        got[order[mu]].cost.toFixed(1),
        "step",
        step.toFixed(3),
        best.r.mph.toFixed(1),
        "mph",
        best.r.rpm.toFixed(0),
        "rpm",
        "bent",
        ((best.r.bent * 180) / Math.PI).toFixed(0),
        "plate",
        heightAtPlate(best.r).toFixed(2),
        "elbow",
        best.r.sideways.toFixed(0),
        "gone",
        best.r.gone?.toFixed(3),
        "reach",
        best.r.farthest.toFixed(2),
        "wrist",
        best.r.rates["wrist bends"].toFixed(0),
        "v",
        best.r.v.map((v) => v.toFixed(1)).join(","),
        "spin",
        best.r.spin.map((v) => v.toFixed(0)).join(","),
      );
  }
  save();
  console.log("rounds", round, "best", best.cost);
  process.exit(0);
}
