/**
 * Trial for `_bmad-output/planning-artifacts/one-physics-world/the-throw.md`: a pitch by forces alone.
 *
 * A trunk, an arm and a hand with weight, in Rapier. Joints turn by torques with a pitcher's limits;
 * the ball is held by the push and friction of the fingers only. Recorded motion is just what the
 * torques aim at. Nothing sets the speed or the spin of the ball.
 *
 * World: x to first base (a right-hander lets go at a negative x), y up, z from the rubber to home.
 */
import anatomy from "../../../packages/league/src/teams/anatomy.json" with { type: "json" };
import R from "../../../vendor/rapier/rapier.mjs";

await R.init();

export const V = {
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  unit: (a) => V.mul(a, 1 / (V.len(a) || 1)),
};
const { add, sub, mul, dot, cross, len, unit } = V;
/** Quaternions as [x, y, z, w]. */
export const Q = {
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  inv: (q) => [-q[0], -q[1], -q[2], q[3]],
  turn: (q, v) => {
    const t = mul(cross(q, v), 2);
    return add(add(v, t, q[3]), cross(q, t));
  },
  about: (axis, angle) => [...mul(axis, Math.sin(angle / 2)), Math.cos(angle / 2)],
  /** The turn as a vector: its axis, as long as its angle. */
  log: (q) => {
    const s = q[3] < 0 ? -1 : 1;
    const n = Math.hypot(q[0], q[1], q[2]);
    return n < 1e-9 ? [0, 0, 0] : mul(q, (s * 2 * Math.atan2(n, q[3] * s)) / n);
  },
  basis: (x, y, z) => {
    const [a, b, c, d, e, f, g, h, i] = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
    const t = a + e + i;
    let q;
    if (t > 0) q = [h - f, c - g, d - b, 1 + t];
    else if (a > e && a > i) q = [1 + a - e - i, b + d, c + g, h - f];
    else if (e > i) q = [b + d, 1 + e - a - i, f + h, c - g];
    else q = [c + g, f + h, 1 + i - a - e, d - b];
    const n = Math.hypot(...q);
    return q.map((v) => v / n);
  },
  mix: (a, b, k) => {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    const q = a.map((v, i) => v * (1 - k) + b[i] * k * s);
    const n = Math.hypot(...q);
    return q.map((v) => v / n);
  },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Reference frames of the segments from joint places. Right-handed pitchers only, so far. */
const segments = (f, shift = [0, 0, 18.44]) => {
  const at = (n) => add(f[n], shift);
  const spread = (y, x) => {
    const Y = unit(y);
    const Z = unit(cross(x, Y));
    return Q.basis(cross(Y, Z), Y, Z);
  };
  const [sh, el, wr] = [at("upperarm_r"), at("lowerarm_r"), at("hand_r")];
  const a = unit(sub(el, sh));
  const b = unit(sub(wr, el));
  const hinge = unit(cross(a, b));
  const d = unit(sub(at("fingers_r"), wr));
  const thumb = sub(at("thumb_r"), wr);
  const mid = mul(add(at("thigh_l"), at("thigh_r")), 0.5);
  return {
    pelvisAt: at("pelvis"),
    pelvis: spread(sub(at("spine_01"), mid), sub(at("thigh_l"), at("thigh_r"))),
    chest: spread(sub(at("neck_01"), at("spine_03")), sub(at("clavicle_l"), at("clavicle_r"))),
    upper: Q.basis(hinge, a, cross(hinge, a)),
    fore: Q.basis(hinge, b, cross(hinge, b)),
    // Fingers along y, the thumb of a right hand toward -x, the palm looks toward -z.
    hand: spread(d, mul(thumb, -1)),
    collar: at("clavicle_r"),
    waist: at("spine_02"),
    neck: at("neck_01"),
    sh,
    el,
    wr,
  };
};

export const frameOf = (posed) => segments(posed, [0, 0, 0]);

/**
 * The arm slot of a form. A pitcher's upper arm stands about square to his trunk whatever the slot;
 * what makes a sidearmer is that his trunk doesn't lean away from the arm. So the trunk leans, in
 * radians toward the glove side, and arm and hand go with it, from the stride to the release.
 */
const leaning = (moment, lean, t) => {
  if (!lean) return moment;
  const k = clamp((t + 0.24) / 0.16, 0, 1);
  const q = Q.about([0, 0, 1], -lean * k * k * (3 - 2 * k));
  const out = { ...moment };
  for (const n of ["chest", "upper", "fore", "hand"]) out[n] = Q.mul(q, moment[n]);
  for (const n of ["neck", "collar", "sh", "el", "wr"])
    out[n] = add(moment.waist, Q.turn(q, sub(moment[n], moment.waist)));
  return out;
};

export const readAim = (recorded, { lean = 0 } = {}) => {
  const all = recorded.frames.map((f) => ({ t: f.t, ...segments(f) }));
  const dt = all[1].t - all[0].t;
  const at = (t) => {
    const i = clamp((t - all[0].t) / dt, 0, all.length - 1.001);
    const [a, b, k] = [all[Math.floor(i)], all[Math.floor(i) + 1], i % 1];
    const out = {};
    for (const n of ["pelvis", "chest", "upper", "fore", "hand"]) out[n] = Q.mix(a[n], b[n], k);
    for (const n of ["pelvisAt", "waist", "neck", "collar", "sh", "el", "wr"])
      out[n] = add(mul(a[n], 1 - k), b[n], k);
    return leaning(out, lean, t);
  };
  return at;
};

/**
 * How much stronger today's average pitcher is than those who were measured. They threw about 85 to
 * 87 mph, today's right-handers 95 (2026), and the same pitcher's torque grows about with the square
 * of the speed. Legs and trunk are estimates, and grow along.
 */
const TODAY = Number(globalThis.process?.env.TODAY ?? 1);
/** Newton metres a professional gives at most, and radians a second at which nothing is left. */
const MEASURED = {
  // Legs on hips (what feet 0.7 m apart can give on the ground), then the trunk: turning, bending
  // forward, bending aside. Estimates.
  hips: { most: [380, 380, 380], fades: [30, 30, 30] },
  trunk: { most: [200, 320, 280], fades: [25, 30, 25] },
  // Bringing the arm across, turning it in, lifting it. Fleisig et al. 1995 for the second.
  shoulder: { most: [110, 75, 95], fades: [70, 170, 70] },
  /**
   * The shoulder blade and collarbone, which carry the shoulder forward round the ribs. Thorax, then
   * shoulder blade, then arm is the order in real pitchers. Nobody measured this torque in pitchers:
   * 600 N at 17 cm from the breastbone is an estimate. Radians it goes to either side.
   */
  blade: { most: 100, fades: 25, reach: 0.4 },
  elbow: { most: 60, fades: 75 },
  // Bending the wrist, sideways, turning the forearm.
  wrist: { most: [22, 14, 10], fades: [90, 60, 90] },
  /** Newtons of the back leg forward and the front leg against it. */
  legs: { push: 0.45, brace: 1.3, up: 1.6 },
  /** Newtons of index or middle finger, and of the thumb. */
  finger: [140, 110],
};
const stronger = ({ most, ...rest }) => ({
  ...rest,
  most: Array.isArray(most) ? most.map((n) => n * TODAY) : most * TODAY,
});
export const STRENGTH = {
  ...MEASURED,
  ...Object.fromEntries(
    ["hips", "trunk", "shoulder", "blade", "elbow", "wrist"].map((k) => [k, stronger(MEASURED[k])]),
  ),
};

const DEG = Math.PI / 180;
/**
 * How far a hand goes, in radians: the usual ranges of healthy adults (AAOS). Bone and ligament end
 * it. They begin to push back at a share of the way and ever harder from there, bending and leaning
 * together, since nobody leans the hand far while it is bent far.
 */
export const REACH = {
  wrist: { forward: 80 * DEG, back: 70 * DEG, little: 30 * DEG, thumb: 20 * DEG },
  forearm: { over: 80 * DEG, under: 80 * DEG },
  /**
   * The upper arm seen from the chest, shoulder blade included: laid back, about 175 degrees in good
   * pitchers and never far over that, and drawn back behind the line of the shoulders. From `starts`
   * on, tendons and the joint's capsule pull it back like a spring, in newton metres a radian: about
   * as much as was measured in pitchers at the farthest.
   */
  shoulder: {
    back: 185 * DEG,
    behind: 45 * DEG,
    starts: [160 * DEG, 20 * DEG],
    firm: [150, 150],
    slows: 0.6,
  },
  /** Joules a radian of share squared, the share where it starts, and newton metres a radian a second. */
  ends: { firm: 100, starts: 0.8, slows: 0.08 },
  /** The middle joint of index and middle finger, then the thumb's last one: hardly backward. */
  finger: [-5 * DEG, 110 * DEG],
  thumb: [-15 * DEG, 80 * DEG],
};
/** How a hand stands on its forearm: bent forward, leaned to the thumb's side, turned palm up. */
export const wristOf = (fore, hand) => {
  const q = Q.mul(Q.inv(fore), hand);
  const [x, y, z] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((v) => Q.turn(q, v));
  const under = Math.atan2(z[0], z[2]) - Math.PI / 2;
  return {
    forward: Math.asin(clamp(z[1], -1, 1)),
    thumb: Math.atan2(x[1], y[1]),
    under: under < -Math.PI ? under + 2 * Math.PI : under,
  };
};

/** How the upper arm stands on the chest: laid back (90 is a forearm straight up), and drawn forward. */
export const shoulderOf = (chest, upper, fore) => {
  const [right, up, ahead] = [
    [-1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((v) => Q.turn(chest, v));
  const arm = Q.turn(upper, [0, 1, 0]);
  const level = (v) => unit(sub(v, mul(arm, dot(v, arm))));
  const front = level(ahead);
  const lies = level(Q.turn(fore, [0, 1, 0]));
  const back = Math.atan2(dot(lies, cross(arm, front)), dot(lies, front));
  return {
    back: back < -Math.PI / 2 ? back + 2 * Math.PI : back,
    ahead: Math.atan2(dot(arm, ahead), dot(arm, right)),
    out: Math.acos(clamp(-dot(arm, up), -1, 1)),
  };
};

// The partial rig uses effective trunk masses. Its fingers are separate from the palm.
const MASS = {
  hips: anatomy.throw.effectiveHips,
  chest: anatomy.throw.effectiveChest,
  upper: anatomy.mass.upper,
  fore: anatomy.mass.fore,
  palm: anatomy.throw.palm,
};
const BALL = { radius: 0.0366, mass: 0.1453 };
const box3 = (v) => ({ x: v[0], y: v[1], z: v[2] });
const quat = (q) => ({ x: q[0], y: q[1], z: q[2], w: q[3] });
const arr = (v) => [v.x, v.y, v.z];
const arrQ = (q) => [q.x, q.y, q.z, q.w];

/** The hand: metres from the wrist, in the hand's own axes. */
const FINGERS = {
  index: { from: [-0.022, 0.094, 0], long: [0.045, 0.047], thick: 0.0085, mass: 0.0005 },
  middle: { from: [0.0, 0.097, 0], long: [0.049, 0.05], thick: 0.0088, mass: 0.00055 },
  thumb: { from: [-0.03, 0.062, -0.045], long: [0.036, 0.03], thick: 0.0105, mass: 0.0006 },
};

/**
 * Where the ball lies and which way each finger bends round it. `tips`: from the middle of the ball
 * to where the last joint touches it.
 */
export const GRIPS = {
  fastball: {
    ball: [-0.006, 0.142, -0.047],
    tips: { index: [-0.28, 0.6, 0.72], middle: [0.26, 0.62, 0.72], thumb: [-0.1, -0.75, -0.6] },
  },
  curveball: {
    ball: [-0.004, 0.134, -0.046],
    tips: { index: [-0.55, 0.55, 0.55], middle: [-0.12, 0.72, 0.68], thumb: [0.1, -0.78, -0.55] },
  },
  // Farther out on the ball than a cutter's, so that the fingers go past it more than behind it.
  slider: {
    ball: [-0.006, 0.141, -0.047],
    tips: { index: [-0.06, 0.63, 0.72], middle: [0.44, 0.52, 0.7], thumb: [0, -0.76, -0.6] },
  },
  // Deep in the hand and fingers apart: the arm goes as fast as ever and the ball doesn't.
  changeup: {
    ball: [-0.004, 0.138, -0.047],
    tips: { index: [-0.5, 0.55, 0.68], middle: [0.3, 0.6, 0.72], thumb: [-0.15, -0.74, -0.6] },
  },
  // A fastball whose fingers press on the inner side: it turns about a leaning axis and runs.
  sinker: {
    ball: [-0.006, 0.142, -0.047],
    tips: { index: [-0.4, 0.57, 0.7], middle: [0.14, 0.64, 0.73], thumb: [-0.14, -0.75, -0.6] },
  },
  // And on the outer side.
  cutter: {
    ball: [-0.006, 0.141, -0.047],
    tips: { index: [-0.16, 0.62, 0.72], middle: [0.36, 0.59, 0.7], thumb: [-0.04, -0.76, -0.6] },
  },
  // Wide apart, and lower on the ball: they hardly pull it round.
  splitter: {
    ball: [-0.004, 0.138, -0.047],
    tips: { index: [-0.66, 0.44, 0.6], middle: [0.56, 0.46, 0.64], thumb: [-0.08, -0.75, -0.6] },
  },
};

/** Two links from `from` whose second one rests on the ball with its pad at `tip`. */
const bend = (finger, ball, tip) => {
  const { from, long, thick } = finger;
  const touch = add(ball, unit(tip), BALL.radius + thick);
  const [l1, l2] = [long[0], long[1] * 0.72];
  const line = sub(touch, from);
  const far = Math.min(len(line), (l1 + l2) * 0.999);
  const way = unit(line);
  // The knuckles stand out away from the ball.
  const out = sub(from, ball);
  const lift = unit(sub(out, mul(way, dot(out, way))));
  const c = (l1 * l1 + far * far - l2 * l2) / (2 * l1 * far);
  const s = Math.sqrt(Math.max(0, 1 - c * c));
  const knee = add(add(from, way, l1 * c), lift, l1 * s);
  const second = unit(sub(touch, knee));
  return {
    knee,
    first: unit(sub(knee, from)),
    second,
    axis: unit(cross(lift, way)),
    touch,
    end: add(knee, second, long[1]),
  };
};

const HZ = 5000;
/** Newtons per metre of a finger holding on. */
const PAD = 16000;
/** A finger with nothing to hold: how much of that is gone, and radians it curls at the knuckle. */
const LOOSE = { gives: 0.95, bent: 0.35 };
/** Knots of what a pitcher has learned: how far each aim runs ahead of the recording, and when. */
export const KNOTS = [-0.14, -0.1, -0.07, -0.045, -0.032, -0.021, -0.01, 0.005];
/** The first throws were learned with fewer of them near the release. */
const FEWER = [-0.14, -0.1, -0.07, -0.045, -0.025, -0.01, 0.005];
export const LEARNED = [
  ["hipsTurn", 0.72],
  ["trunkTurn", 0.9],
  ["trunkBend", 0.72],
  ["trunkSide", 0.54],
  ["across", 0.9],
  ["turnIn", 1.44],
  ["lift", 0.72],
  ["elbow", 1.26],
  ["wristBend", 0.9],
  ["wristSide", 0.45],
  ["forearmTurn", 0.72],
  ["shoulderForward", 0.5],
];
/** Rows and knots by how much was learned: first without a shoulder blade that moves. */
const LAYOUTS = { 83: [11, FEWER], 94: [11, KNOTS] };
export const SIZE = LEARNED.length * KNOTS.length + 6;
const TAIL = 6;
/**
 * Last of all, for those who learn it, how the grip differs: both fingertips along and up the ball,
 * the thumb's, and how far out the ball lies.
 */
const GRIP = 7;
/**
 * And after that how index and middle finger pull through as the ball rolls off them: when it starts,
 * and how far each bends at the knuckle. The pull has to come out of the same newtons as the push.
 */
const PULL = 3;
/** What was learned about moving, about the grip and about the fingers' pull. */
export const partsOf = (x) => {
  const moves = [83, 94, SIZE].find(
    (n) =>
      x.length >= n && x.length <= n + GRIP + PULL && [0, GRIP, GRIP + PULL].includes(x.length - n),
  );
  const [grip, pull] = [x.slice(moves, moves + GRIP), x.slice(moves + GRIP)];
  return [x.slice(0, moves), grip.length ? grip : null, pull.length ? pull : null];
};
const gripped = ({ ball, tips }, by) => {
  if (!by) return { ball, tips };
  const [ix, iy, mx, my, tx, ty, out] = Array.from(by, (v) => clamp(v, -2.5, 2.5) * 0.12);
  const { index, middle, thumb } = tips;
  return {
    ball: add(ball, [0, out * 0.05, 0]),
    tips: {
      index: add(index, [ix, iy, 0]),
      middle: add(middle, [mx, my, 0]),
      thumb: add(thumb, [tx, ty, 0]),
    },
  };
};
export const layoutOf = (x) => LAYOUTS[x.length] ?? [LEARNED.length, KNOTS];
const knotAt = (x, row, t) => {
  const [rows, knots] = layoutOf(x);
  if (row >= rows) return 0;
  const last = knots.length - 1;
  const at = row * knots.length;
  if (t <= knots[0]) return x[at] * clamp((t + 0.24) / 0.1, 0, 1);
  if (t >= knots[last]) return x[at + last];
  let i = 0;
  while (knots[i + 1] < t) i += 1;
  const k = (t - knots[i]) / (knots[i + 1] - knots[i]);
  return x[at + i] * (1 - k) + x[at + i + 1] * k;
};
/** What was learned with fewer knots or joints, laid over all of them. */
export const inFull = (x) => [
  ...LEARNED.flatMap((_, row) => KNOTS.map((t) => knotAt(x, row, t))),
  ...x.slice(-TAIL),
];

export const throwBall = (
  recorded,
  {
    x: learned = new Float64Array(SIZE),
    kind = "fastball",
    kg = 95,
    from = -0.26,
    until = 0.03,
    stay = false,
    /** Seconds he is watched after the ball is gone, for where his arm and hand go. */
    follow = 0.004,
    see,
    hz = HZ,
    strength = STRENGTH,
    /**
     * How many times as fast somebody throws who does all of this the same and has the square of it in
     * strength. Then every force grows alike, but for weight: so this only makes weight count less.
     */
    pace = 1,
    /** Radians the whole of him bends farther forward, to throw lower: only weight pulls another way. */
    bow = 0,
  } = {},
) => {
  const [x, hold, pull] = partsOf(learned);
  const world = new R.World({
    x: 0,
    y: (-9.81 / pace ** 2) * Math.cos(bow),
    z: (9.81 / pace ** 2) * Math.sin(bow),
  });
  world.timestep = 1 / hz;
  world.numSolverIterations = 8;
  // Fingertips give two or three millimetres when pressed hard.
  world.integrationParameters.contact_natural_frequency = 250;
  const tail = x.slice(-TAIL);
  // How much quicker than on the recording he goes about it.
  const tempo = 1 + clamp(tail[4], -1, 2) * 0.25;
  const aimAt = (t) => recorded(t * tempo);
  const start = aimAt(from);
  const soon = aimAt(from + 0.004);
  const body = (at, turn, mass, inertia, velocity = [0, 0, 0], spin = [0, 0, 0]) =>
    world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setTranslation(...at)
        .setRotation(quat(turn))
        .setLinvel(...velocity)
        .setAngvel(box3(spin))
        .setAdditionalMassProperties(mass, box3([0, 0, 0]), box3(inertia), quat([0, 0, 0, 1])),
    );
  const spinOf = (n) => mul(Q.log(Q.mul(soon[n], Q.inv(start[n]))), 1 / 0.004);
  // Joints, from the recorded build. The shoulder is taken where it is as he lets go.
  const near = aimAt(-0.01);
  const local = (frame, point, origin) => Q.turn(Q.inv(frame), sub(point, origin));
  const waist = local(start.pelvis, start.waist, start.pelvisAt);
  const chestUp = 0.24;
  const shoulder = add(local(near.chest, near.sh, near.waist), [0, -chestUp, 0]);
  const upper = len(sub(near.el, near.sh));
  const fore = len(sub(near.wr, near.el));
  const place = (s) => {
    const w = add(s.pelvisAt, Q.turn(s.pelvis, waist));
    const chest = add(w, Q.turn(s.chest, [0, chestUp, 0]));
    const sh = add(chest, Q.turn(s.chest, shoulder));
    const el = add(sh, Q.turn(s.upper, [0, upper, 0]));
    const wr = add(el, Q.turn(s.fore, [0, fore, 0]));
    return { hips: s.pelvisAt, waist: w, chest, sh, el, wr };
  };
  const [p0, p1] = [place(start), place(soon)];
  const going = (f) => mul(sub(f(p1, soon), f(p0, start)), 1 / 0.004);
  const long = (m, l, k) => {
    const i = m * (l * k) ** 2;
    return [i, m * (l * 0.14) ** 2, i];
  };
  const uc = 0.577 * upper;
  const fc = 0.457 * fore;
  const hips = body(
    p0.hips,
    start.pelvis,
    kg * MASS.hips,
    [1.0, 0.8, 1.0].map((v) => (v * kg) / 95),
    going((p) => p.hips),
    spinOf("pelvis"),
  );
  const chest = body(
    p0.chest,
    start.chest,
    kg * MASS.chest,
    [2.1, 0.62, 1.9].map((v) => (v * kg) / 95),
    going((p) => p.chest),
    spinOf("chest"),
  );
  // The shoulder blade swings about an upright line of the chest, at the inner end of the collarbone.
  const moves = layoutOf(x)[0] === LEARNED.length;
  const collar = add(local(near.chest, near.collar, near.waist), [0, -chestUp, 0]);
  const bladeAt = mul(add(collar, shoulder), 0.5);
  const forward = (s) => {
    const v = Q.turn(Q.inv(s.chest), sub(s.sh, s.collar));
    const was = sub(shoulder, collar);
    return clamp(
      Math.atan2(v[0], v[2]) - Math.atan2(was[0], was[2]),
      -strength.blade.reach,
      strength.blade.reach,
    );
  };
  const blade =
    moves &&
    body(
      add(p0.chest, Q.turn(start.chest, bladeAt)),
      start.chest,
      kg * anatomy.throw.blade,
      [0.006, 0.006, 0.006],
      going((p, s) => add(p.chest, Q.turn(s.chest, bladeAt))),
      spinOf("chest"),
    );
  const middle = (s, p, n, joint, c) => add(p[joint], Q.turn(s[n], [0, c, 0]));
  const upperArm = body(
    middle(start, p0, "upper", "sh", uc),
    start.upper,
    kg * MASS.upper,
    long(kg * MASS.upper, upper, 0.28),
    going((p, s) => middle(s, p, "upper", "sh", uc)),
    spinOf("upper"),
  );
  const foreArm = body(
    middle(start, p0, "fore", "el", fc),
    start.fore,
    kg * MASS.fore,
    long(kg * MASS.fore, fore, 0.27),
    going((p, s) => middle(s, p, "fore", "el", fc)),
    spinOf("fore"),
  );
  const palmAt = 0.05;
  const handSpin = spinOf("hand");
  const wristGoes = going((p) => p.wr);
  const inHand = (v) => add(p0.wr, Q.turn(start.hand, v));
  const goes = (v) => add(wristGoes, cross(handSpin, Q.turn(start.hand, v)));
  const pm = kg * MASS.palm;
  const palm = body(
    inHand([0, palmAt, 0]),
    start.hand,
    pm,
    [pm * 0.0011, pm * 0.0009, pm * 0.0018],
    goes([0, palmAt, 0]),
    handSpin,
  );
  const tie = (a, b, atA, atB, axis) => {
    const j = axis
      ? R.JointData.revoluteWithAxes(box3(atA), box3(atB), box3(axis[0]), box3(axis[1]))
      : R.JointData.spherical(box3(atA), box3(atB));
    return world.createImpulseJoint(j, a, b, true);
  };
  tie(hips, chest, waist, [0, -chestUp, 0]);
  if (blade) {
    tie(chest, blade, collar, sub(collar, bladeAt), [
      [0, 1, 0],
      [0, 1, 0],
    ]);
    tie(blade, upperArm, sub(shoulder, bladeAt), [0, -uc, 0]);
  } else tie(chest, upperArm, shoulder, [0, -uc, 0]);
  tie(
    upperArm,
    foreArm,
    [0, upper - uc, 0],
    [0, -fc, 0],
    [
      [1, 0, 0],
      [1, 0, 0],
    ],
  );
  tie(foreArm, palm, [0, fore - fc, 0], [0, -palmAt, 0]);

  // The hand's skin: soft and a little sticky.
  const skin = (desc) =>
    desc
      .setMass(0)
      .setFriction(1)
      .setRestitution(0)
      .setFrictionCombineRule(R.CoefficientCombineRule.Multiply)
      .setCollisionGroups(0x00010002);
  const grip = gripped(GRIPS[kind], hold);
  const fingers = {};
  for (const [name, finger] of Object.entries(FINGERS)) {
    const b = bend(finger, grip.ball, grip.tips[name]);
    const links = [
      [finger.from, b.knee, b.first, finger.mass * 0.55],
      [b.knee, b.end, b.second, finger.mass * 0.45],
    ].map(([f, to, way, share], i) => {
      const at = mul(add(f, to), 0.5);
      const frame = Q.basis(b.axis, way, cross(b.axis, way));
      const l = finger.long[i];
      const m = kg * share;
      const link = body(
        inHand(at),
        Q.mul(start.hand, frame),
        m,
        [m * l * l * 0.1, m * 0.00008, m * l * l * 0.1],
        goes(at),
        handSpin,
      );
      world.createCollider(skin(R.ColliderDesc.capsule(l / 2, finger.thick)), link);
      return { link, frame, l };
    });
    const up = tie(
      palm,
      links[0].link,
      sub(finger.from, [0, palmAt, 0]),
      [0, -links[0].l / 2, 0],
      [b.axis, [1, 0, 0]],
    );
    const on = tie(
      links[0].link,
      links[1].link,
      [0, links[0].l / 2, 0],
      [0, -links[1].l / 2, 0],
      [
        [1, 0, 0],
        [1, 0, 0],
      ],
    );
    on.setLimits(...(name === "thumb" ? REACH.thumb : REACH.finger));
    // The joints' own zero is a straight finger along the first axis; the grip is where they are now.
    fingers[name] = {
      links,
      up,
      on,
      axis: b.axis,
      touch: b.touch,
      inward: mul(unit(grip.tips[name]), -1),
      pad: finger.long[1] * 0.72,
    };
  }
  const ball = body(inHand(grip.ball), [0, 0, 0, 1], 0, [0, 0, 0], goes(grip.ball), handSpin);
  ball.setAllowFastRotation(true);
  world.createCollider(
    R.ColliderDesc.ball(BALL.radius)
      .setMass(BALL.mass)
      .setFriction(0.9)
      .setRestitution(0.05)
      .setFrictionCombineRule(R.CoefficientCombineRule.Multiply)
      .setCollisionGroups(0x00020001),
    ball,
  );
  const weight = (kg * 9.81) / pace ** 2;
  const peak = {};
  const note = (n, v) => {
    peak[n] = Math.max(peak[n] ?? 0, Math.abs(v));
  };
  /** Torque toward an aim, no more than there is, and less the faster the joint already goes that way. */
  const drive = (want, rate, most, fades, name) => {
    const less = want * rate > 0 ? Math.max(0, 1 - Math.abs(rate) / fades) : 1.15;
    const got = clamp(want, -most * less, most * less);
    if (name) note(name, got);
    return got;
  };
  const neckAt = add(local(near.chest, near.neck, near.waist), [0, -chestUp, 0]);
  const onto = (b, v) => add(arr(b.translation()), Q.turn(arrQ(b.rotation()), v));
  const rates = {};
  const fastest = (n, v) => {
    rates[n] = Math.max(rates[n] ?? 0, v);
  };
  const steps = Math.round((until - from) * hz);
  let gone = null;
  let left = null;
  const stateOf = (thing) => {
    const at = arr(thing.translation());
    return {
      at,
      v: arr(thing.linvel()),
      spin: arr(thing.angvel()),
      hand: sub(at, arr(palm.translation())),
    };
  };
  let bent = 0;
  let elbowBent = Math.PI / 2;
  // The farthest share of its reach that the hand went, thrown and followed through.
  let farthest = 0;
  // How far the upper arm was laid back, in radians.
  let laidBack = 0;
  // What bone and ligament of the elbow carry sideways, from how forearm, hand and ball speed up over
  // the last 4 ms. `numbers.mjs` measures the same on the recorded frames, more finely.
  let sideways = 0;
  const lag = Math.round((0.004 * hz) / 4);
  const speeds = [];
  const loadNow = (elbow, side) => {
    const parts = [
      foreArm,
      palm,
      ball,
      ...Object.values(fingers).flatMap((f) => f.links.map((l) => l.link)),
    ];
    speeds.push(parts.map((b) => arr(b.linvel())));
    if (speeds.length <= lag) return 0;
    const before = speeds.shift();
    const load = parts.reduce(
      (sum, b, k) => {
        const gains = mul(sub(speeds.at(-1)[k], before[k]), hz / 4 / lag);
        const arm = sub(arr(b.translation()), elbow);
        return add(sum, cross(arm, add(gains, [0, 9.81, 0])), b.mass());
      },
      [0, 0, 0],
    );
    return Math.abs(dot(load, side));
  };
  const torque = {};
  const both = (a, b, t) => {
    b.addTorque(box3(t), true);
    a.addTorque(box3(mul(t, -1)), true);
  };
  for (let i = 0; i < steps; i += 1) {
    const t = from + i / hz;
    const [aim, next] = [aimAt(t), aimAt(t + 0.002)];
    // Once the ball is gone there is nothing left to throw: he stops trying and lets the arm run out.
    const after = gone === null ? 0 : clamp((t - gone) / 0.02, 0, 1);
    const ahead = (n) => knotAt(x, n, t) * LEARNED[n][1] * (1 - after);
    const rate = (n) => mul(Q.log(Q.mul(next[n], Q.inv(aim[n]))), 500);
    const [qh, qc, qu, qf, qp] = [hips, chest, upperArm, foreArm, palm].map((b) =>
      arrQ(b.rotation()),
    );
    const [wh, wc, wu, wf, wp] = [hips, chest, upperArm, foreArm, palm].map((b) => arr(b.angvel()));
    for (const b of [hips, chest, upperArm, foreArm, palm, ...(blade ? [blade] : [])]) {
      b.resetForces(true);
      b.resetTorques(true);
    }

    // Legs: they push the hips along and turn them, against the ground.
    const off = sub(aim.pelvisAt, arr(hips.translation()));
    const slow = sub(mul(sub(next.pelvisAt, aim.pelvisAt), 500), arr(hips.linvel()));
    const push = [0, 1, 2].map((k) => kg * (off[k] * 220 + slow[k] * 25));
    push[1] = clamp(push[1] + weight, 0, strength.legs.up * weight);
    push[2] = clamp(push[2], -strength.legs.brace * weight, strength.legs.push * weight);
    push[0] = clamp(push[0], -0.4 * weight, 0.4 * weight);
    hips.addForce(box3(push), true);
    note("push", push[2] > 0 ? push[2] : 0);
    note("brace", push[2] < 0 ? push[2] : 0);
    const up = [0, 1, 0];
    const hipsAim = Q.mul(Q.about(up, ahead(0)), aim.pelvis);
    const eh = Q.log(Q.mul(hipsAim, Q.inv(qh)));
    const rh = sub(rate("pelvis"), wh);
    hips.addTorque(
      box3(
        [0, 1, 2].map((k) =>
          drive(
            eh[k] * 1500 + rh[k] * 60,
            wh[k],
            strength.hips.most[k],
            strength.hips.fades[k],
            "hips",
          ),
        ),
      ),
      true,
    );

    // Every other joint in the frame of what it hangs on, about the axes a pitcher has muscles for.
    const spin3 = (parent, child, want, along, wantRate, isRate, gains, { most, fades }, names) => {
      const e = Q.log(Q.mul(want, Q.inv(child)));
      const rel = sub(isRate, wantRate.parent);
      const total = along.reduce(
        (sum, axis, k) => {
          const got = drive(
            dot(e, axis) * gains[k][0] + dot(sub(wantRate.child, isRate), axis) * gains[k][1],
            dot(rel, axis),
            most[k],
            fades[k],
            names[k],
          );
          torque[names[k]] = got;
          return add(sum, axis, got);
        },
        [0, 0, 0],
      );
      return total;
    };
    const chestIn = Q.mul(qh, Q.mul(Q.inv(aim.pelvis), aim.chest));
    const [cx, cy, cz] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].map((v) => Q.turn(qc, v));
    const chestAim = Q.mul(
      Q.about(cz, ahead(3)),
      Q.mul(Q.about(cx, ahead(2)), Q.mul(Q.about(cy, ahead(1)), chestIn)),
    );
    both(
      hips,
      chest,
      spin3(
        hips,
        qc,
        chestAim,
        [cy, cx, cz],
        { parent: wh, child: add(wh, sub(rate("chest"), rate("pelvis"))) },
        wc,
        [
          [1200, 45],
          [1500, 90],
          [1500, 90],
        ],
        strength.trunk,
        ["trunk turn", "trunk bend", "trunk side"],
      ),
    );

    if (blade) {
      const turned = Q.mul(Q.inv(qc), arrQ(blade.rotation()));
      const now = 2 * Math.atan2(turned[1], turned[3]);
      const rel = dot(sub(arr(blade.angvel()), wc), cy);
      const { most, fades, reach } = strength.blade;
      const wanted = clamp(forward(aim) + ahead(11), -reach, reach);
      let got = drive((wanted - now) * 900 - rel * 8, rel, most, fades, "shoulder blade");
      torque["shoulder blade"] = got;
      // Ribs and ligaments end the way.
      const past = Math.abs(now) - reach;
      if (past > 0) got -= Math.sign(now) * past * 3000 + rel * 6;
      both(chest, blade, mul(cy, got));
    }

    // Shoulder: across the chest, about the arm itself, and up.
    const armIn = Q.mul(qc, Q.mul(Q.inv(aim.chest), aim.upper));
    const a = Q.turn(qu, [0, 1, 0]);
    const lifted = unit(cross(a, cross(cy, a)));
    const aside = cross(a, lifted);
    const armAim = Q.mul(
      Q.about(a, ahead(5)),
      Q.mul(Q.about(aside, ahead(6)), Q.mul(Q.about(lifted, ahead(4)), armIn)),
    );
    const armTorque = spin3(
      chest,
      qu,
      armAim,
      [lifted, a, aside],
      { parent: wc, child: add(wc, sub(rate("upper"), rate("chest"))) },
      wu,
      [
        [420, 14],
        [260, 2.4],
        [420, 14],
      ],
      strength.shoulder,
      ["arm across", "arm turning in", "arm up"],
    );
    both(chest, upperArm, armTorque);
    // And where its own joint ends it.
    const lies = shoulderOf(qc, qu, qf);
    const cap = REACH.shoulder;
    const armGoes = sub(wu, wc);
    const spring = (axis, past, firm) =>
      both(
        chest,
        upperArm,
        mul(axis, past * firm - dot(armGoes, axis) * cap.slows * Math.min(1, past / 0.1)),
      );
    const laid = lies.back - cap.starts[0];
    // With the elbow nearly straight, how far the arm is turned about itself is hardly to be told.
    if (laid > 0)
      spring(mul(a, -1), laid, cap.firm[0] * Math.min(1, 2 * Math.sin(Math.max(0, elbowBent))));
    const behind = -lies.ahead - cap.starts[1];
    if (behind > 0) spring(cy, behind, cap.firm[1]);
    if (t > -0.12 && elbowBent > 0.35)
      farthest = Math.max(farthest, lies.back / cap.back, -lies.ahead / cap.behind);
    if (t > -0.12 && elbowBent > 0.35) laidBack = Math.max(laidBack, lies.back);

    // Elbow: a hinge. What keeps it from bending sideways is bone and ligament, the joint itself.
    const h = Q.turn(qu, [1, 0, 0]);
    const is = Math.atan2(dot(cross(a, Q.turn(qf, [0, 1, 0])), h), dot(a, Q.turn(qf, [0, 1, 0])));
    elbowBent = is;
    const aimBent = Math.acos(
      clamp(dot(Q.turn(aim.upper, [0, 1, 0]), Q.turn(aim.fore, [0, 1, 0])), -1, 1),
    );
    const er = dot(sub(wf, wu), h);
    let et = drive(
      (aimBent - ahead(7) - is) * 260 - er * 1.6,
      er,
      strength.elbow.most,
      strength.elbow.fades,
      "elbow",
    );
    torque.elbow = et;
    if (gone === null) {
      fastest("elbow straightens", -er);
      bent = is;
    }
    if (is < 0.2) et += (0.2 - is) * 500 - Math.min(0, er) * 3;
    both(upperArm, foreArm, mul(h, et));

    const [px, py, pz] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].map((v) => Q.turn(qp, v));
    if (gone === null) {
      fastest("wrist bends", Math.abs(dot(sub(wp, wf), px)));
      fastest("shoulder turns in", -dot(sub(wu, wc), a));
    }
    const handIn = Q.mul(qf, Q.mul(Q.inv(aim.fore), aim.hand));
    const handAim = Q.mul(
      Q.about(py, ahead(10)),
      Q.mul(Q.about(pz, ahead(9)), Q.mul(Q.about(px, ahead(8)), handIn)),
    );
    both(
      foreArm,
      palm,
      spin3(
        foreArm,
        qp,
        handAim,
        [px, pz, py],
        { parent: wf, child: add(wf, sub(rate("hand"), rate("fore"))) },
        wp,
        [
          [60, 0.45],
          [60, 0.45],
          [25, 0.12],
        ],
        strength.wrist,
        ["wrist bend", "wrist side", "forearm turn"],
      ),
    );
    // Where bone and ligament end it.
    const { ends } = REACH;
    const stands = wristOf(qf, qp);
    const bendAxis = unit(cross(Q.turn(qf, [0, 1, 0]), pz));
    const far = [
      stands.forward / (stands.forward > 0 ? REACH.wrist.forward : REACH.wrist.back),
      stands.thumb / (stands.thumb > 0 ? REACH.wrist.thumb : REACH.wrist.little),
    ];
    const share = Math.hypot(...far);
    const turnedBy = Math.abs(stands.under) / REACH.forearm[stands.under > 0 ? "under" : "over"];
    if (t > -0.1) farthest = Math.max(farthest, share, turnedBy);
    const goes3 = sub(wp, wf);
    const stop = (axis, push, now) => mul(axis, push - dot(goes3, axis) * ends.slows * now);
    if (share > ends.starts) {
      const firm = (ends.firm * (share - ends.starts)) / share;
      const now = Math.min(1, (share - ends.starts) / 0.1);
      const wide = [
        stands.forward > 0 ? REACH.wrist.forward : REACH.wrist.back,
        stands.thumb > 0 ? REACH.wrist.thumb : REACH.wrist.little,
      ];
      both(foreArm, palm, stop(bendAxis, (firm * far[0]) / wide[0], now));
      both(foreArm, palm, stop(pz, (-firm * far[1]) / wide[1], now));
    }
    if (turnedBy > ends.starts) {
      const much = (ends.firm * (turnedBy - ends.starts)) / REACH.forearm.over;
      const now = Math.min(1, (turnedBy - ends.starts) / 0.1);
      both(foreArm, palm, stop(Q.turn(qf, [0, 1, 0]), -Math.sign(stands.under) * much, now));
    }

    // Fingers hold their pads where the grip has them, pressed a little into the ball: a firmness in
    // newtons, springy, never more than a finger can give. Moments at the knuckles do it.
    const wristAt = add(arr(palm.translation()), py, -palmAt);
    const palmGoes = (at) => add(arr(palm.linvel()), cross(wp, sub(at, arr(palm.translation()))));
    const loosen = tail[0] * 0.01 - 0.008;
    const pulls = pull ? clamp((t - (pull[0] * 0.006 - 0.004)) / 0.012, 0, 1) : 0;
    for (const [n, name] of ["index", "middle", "thumb"].entries()) {
      const f = fingers[name];
      const [l1, l2] = f.links;
      const ready = 0.35 + 0.65 * clamp((t + 0.18) / 0.06, 0, 1);
      const thumb = name === "thumb";
      const lets = thumb ? 1 - clamp((t - loosen) / 0.006, 0, 1) : 1;
      const firm = (thumb ? 85 : 55) * clamp(1 + tail[1 + n] * 0.4, 0.3, 1.8) * ready * (1 - after);
      const bends = thumb
        ? 0
        : (pull ? pulls * clamp(pull[1 + n], -2, 2) * 0.35 * (1 - after) : 0) - LOOSE.bent * after;
      const bow = Q.about(f.axis, -bends);
      const root0 = FINGERS[name].from;
      const touch = bends ? add(root0, Q.turn(bow, sub(f.touch, root0))) : f.touch;
      const inward = bends ? Q.turn(bow, f.inward) : f.inward;
      const target = add(
        wristAt,
        Q.turn(qp, add(touch, inward, -(1 - lets) * 0.03 * (1 - 0.6 * after))),
      );
      const q2 = arrQ(l2.link.rotation());
      const root = add(
        arr(l1.link.translation()),
        Q.turn(arrQ(l1.link.rotation()), [0, -l1.l / 2, 0]),
      );
      const mid = add(arr(l2.link.translation()), Q.turn(q2, [0, -l2.l / 2, 0]));
      const pad = add(mid, Q.turn(q2, [0, f.pad, 0]));
      const velocity = add(
        arr(l2.link.linvel()),
        cross(arr(l2.link.angvel()), sub(pad, arr(l2.link.translation()))),
      );
      let force = add(
        mul(sub(target, pad), PAD * (1 - LOOSE.gives * after)),
        sub(velocity, palmGoes(pad)),
        -14,
      );
      force = add(force, Q.turn(qp, inward), firm * lets);
      const size = len(force);
      const top = strength.finger[thumb ? 1 : 0];
      if (size > top) force = mul(force, top / size);
      l1.link.resetTorques(true);
      l2.link.resetTorques(true);
      const ax = Q.turn(q2, [1, 0, 0]);
      both(palm, l1.link, mul(ax, dot(cross(sub(pad, root), force), ax)));
      both(l1.link, l2.link, mul(ax, dot(cross(sub(pad, mid), force), ax)));
      torque[name] = Math.min(size, top);
    }
    world.step();
    if ((i & 3) === 3 && gone === null) {
      const qe = arrQ(foreArm.rotation());
      const w = Q.turn(qe, [0, 1, 0]);
      const elbow = add(arr(foreArm.translation()), w, -fc);
      const load = loadNow(elbow, cross(Q.turn(qe, [1, 0, 0]), w));
      if (t > -0.12) sideways = Math.max(sideways, load);
    }
    if ((i & 3) === 3 || see) {
      let touched = false;
      world.contactPairsWith(ball.collider(0), () => {});
      for (const f of Object.values(fingers))
        for (const l of f.links)
          world.contactPair(ball.collider(0), l.link.collider(0), (m) => {
            if (m.numSolverContacts() > 0) touched = true;
          });
      if (touched) gone = null;
      else gone ??= t + 1 / hz;
    }
    if (see)
      see({
        t: t + 1 / hz,
        hips,
        chest,
        upperArm,
        foreArm,
        palm,
        fingers,
        ball,
        torque: { ...torque, push: push[2] },
        gone,
        is,
        points: {
          waist: onto(chest, [0, -chestUp, 0]),
          neck: onto(chest, neckAt),
          shoulder: blade ? onto(blade, sub(shoulder, bladeAt)) : onto(chest, shoulder),
          elbow: onto(upperArm, [0, upper - uc, 0]),
        },
      });
    // How it left counts from here on, however long somebody watches the follow-through.
    if (gone === null) left = null;
    else if (!left && t - gone > 0.004) left = stateOf(ball);
    if (left && !stay && t - gone > follow) break;
    if (!Number.isFinite(ball.translation().x)) break;
  }
  const { v, spin: s, at: place2, hand } = left ?? stateOf(ball);
  const result = {
    gone,
    v,
    spin: s,
    at: add(place2, v, gone === null ? 0 : -0.004),
    mph: len(v) * 2.23694,
    rpm: (len(s) * 60) / 2 / Math.PI,
    peak,
    rates,
    held: gone === null,
    /** Radians that the elbow is bent as the ball leaves. */
    bent,
    /** The farthest share of its reach that shoulder, wrist or forearm went. */
    farthest,
    laidBack,
    /** Newton metres that bend the elbow sideways at most. */
    sideways,
    away: len(hand),
  };
  world.free();
  return result;
};
