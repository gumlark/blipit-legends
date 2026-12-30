/**
 * Writes one learned pitch as frames: where every bone and the ball are, and the force in each joint.
 *
 *   node record.mjs <recorded.json> <sequence> <fastball|curveball> <learned.json> <out.json> [seconds after release]
 */
import { readFileSync, writeFileSync } from "node:fs";

import { frameOf, partsOf, Q, readAim, shoulderOf, throwBall, V, wristOf } from "./throw.mjs";

const { add, len, mul, sub, unit, dot } = V;
const [, , file, seq, kind, learned, out, after = 0.06] = process.argv;
const recorded = JSON.parse(readFileSync(file))[seq];
const x = Float64Array.from(JSON.parse(readFileSync(learned)).best);
const tempo = 1 + Math.max(-1, Math.min(2, partsOf(x)[0].at(-2))) * 0.25;
const at = (v) => [v.x, v.y, v.z];
const turn = (q) => [q.x, q.y, q.z, q.w];
const { frames } = recorded;
const dt = frames[1].t - frames[0].t;
const posed = (t) => {
  const i = Math.max(0, Math.min(frames.length - 1.001, (t * tempo - frames[0].t) / dt));
  const [a, b, k] = [frames[Math.floor(i)], frames[Math.floor(i) + 1], i % 1];
  return Object.fromEntries(
    Object.keys(a)
      .filter((n) => n !== "t")
      .map((n) => [n, add(add(mul(a[n], 1 - k), b[n], k), [0, 0, 18.44])]),
  );
};
/** A leg from the moved hip to the foot where the recording has it, the knee on its own side. */
const knee = (hip, foot, l1, l2, toward) => {
  const line = sub(foot, hip);
  const far = Math.min(len(line), (l1 + l2) * 0.9995);
  const way = unit(line);
  const side = unit(sub(sub(toward, hip), mul(way, dot(sub(toward, hip), way))));
  const c = (l1 * l1 + far * far - l2 * l2) / (2 * l1 * far);
  return add(add(hip, way, l1 * c), side, l1 * Math.sqrt(Math.max(0, 1 - c * c)));
};
const end = (b, v) => add(at(b.translation()), Q.turn(turn(b.rotation()), v));
const DEG = Math.PI / 180;
/** The two fingers that don't throw: root in the palm, bones, spread, and the bends of their joints in degrees. */
const IDLE = {
  ring: {
    root: [0.021, 0.092, 0],
    long: [0.041, 0.028, 0.022],
    aside: 0.08,
    folded: [87, 56, 31],
    loose: [24, 36, 18],
  },
  pinky: {
    root: [0.04, 0.082, 0],
    long: [0.033, 0.022, 0.019],
    aside: 0.15,
    folded: [73, 58, 32],
    loose: [18, 36, 20],
  },
};
const all = [];
let n = 0;
const result = throwBall(readAim(recorded, { lean: Number(process.env.LEAN ?? 0) }), {
  x,
  kind,
  hz: 5000,
  until: Number(after),
  stay: true,
  see: (s) => {
    n += 1;
    if (n % 2) return;
    const aim = posed(s.t);
    const was = frameOf(aim);
    const [qh, qc] = [turn(s.hips.rotation()), turn(s.chest.rotation())];
    const hip = at(s.hips.translation());
    const onHips = (p) => add(hip, Q.turn(qh, Q.turn(Q.inv(was.pelvis), sub(p, aim.pelvis))));
    const neck = s.points.neck;
    const onChest = (p) => add(neck, Q.turn(qc, Q.turn(Q.inv(was.chest), sub(p, aim.neck_01))));
    const bones = {
      pelvis: hip,
      waist: s.points.waist,
      spine: onChest(aim.spine_03),
      neck,
      head: onChest(aim.head),
    };
    for (const side of ["l", "r"]) {
      const top = onHips(aim[`thigh_${side}`]);
      const foot = aim[`foot_${side}`];
      bones[`hip_${side}`] = top;
      bones[`knee_${side}`] = knee(
        top,
        foot,
        len(sub(aim[`calf_${side}`], aim[`thigh_${side}`])),
        len(sub(foot, aim[`calf_${side}`])),
        aim[`calf_${side}`],
      );
      bones[`foot_${side}`] = foot;
      bones[`toe_${side}`] = aim[`ball_${side}`];
    }
    for (const k of ["clavicle_l", "upperarm_l", "lowerarm_l", "hand_l", "clavicle_r"])
      bones[k] = onChest(aim[k]);
    Object.assign(bones, {
      shoulder: s.points.shoulder,
      elbow: s.points.elbow,
      wrist: end(s.palm, [0, -0.05, 0]),
    });
    const palm = (v) => end(s.palm, add(v, [0, -0.05, 0]));
    // Ring and little finger aren't in the trial: folded beside each other under the ball, as the
    // player in the game holds it (`grip.py`), and loose once it is gone.
    const open = s.gone === null ? 0 : Math.min(1, Math.max(0, (s.t - s.gone) / 0.05));
    for (const [k, { root, long, aside, folded, loose }] of Object.entries(IDLE)) {
      let [at, angle] = [root, 0];
      bones[k] = [palm(at)];
      long.forEach((l, n) => {
        angle += (folded[n] + (loose[n] - folded[n]) * open) * DEG;
        at = add(at, [aside * l * Math.cos(angle), Math.cos(angle) * l, -Math.sin(angle) * l]);
        bones[k].push(palm(at));
      });
    }
    for (const [k, f] of Object.entries(s.fingers)) {
      const [a, b] = f.links;
      const top = b.link;
      bones[k] = [
        end(a.link, [0, -a.l / 2, 0]),
        end(a.link, [0, a.l / 2, 0]),
        end(top, [0, b.l * 0.04, 0]),
        end(top, [0, b.l / 2, 0]),
      ];
    }
    const ball = {
      at: at(s.ball.translation()),
      turn: turn(s.ball.rotation()),
      v: at(s.ball.linvel()),
      spin: at(s.ball.angvel()),
    };
    all.push({
      t: s.t,
      bones,
      ball,
      bent: s.is,
      torque: s.torque,
      hips: qh,
      chest: qc,
      palm: turn(s.palm.rotation()),
      wrist: wristOf(turn(s.foreArm.rotation()), turn(s.palm.rotation())),
      shoulder: shoulderOf(qc, turn(s.upperArm.rotation()), turn(s.foreArm.rotation())),
      gone: s.gone,
    });
  },
});
const gone =
  all.find((f, i) => f.gone !== null && all.slice(i).every((g) => g.gone !== null))?.gone ?? null;
writeFileSync(
  out,
  JSON.stringify({ tempo, kind, gone, result, frames: all }, (_, v) =>
    typeof v === "number" ? Number(v.toFixed(5)) : v,
  ),
);
console.log(
  kind,
  result.mph.toFixed(1),
  "mph",
  result.rpm.toFixed(0),
  "rpm",
  all.length,
  "frames, gone at",
  gone,
);
