/**
 * Shuts the gloves in Rapier, once, and writes down how their joints turn on the way.
 *
 *   node fold.mjs plates.json gloves.json     (called by leather.py)
 *
 * Every joint of the hand inside carries stiff plates of leather, cut out of the drawn model. Springs
 * pull the thumb and the fingers together. The leather stops where it meets the ball or other
 * leather, so the finger side comes to lie on the thumb side and never goes through it. A glove
 * closes the same way each time, so the game plays the written turns and runs no physics for them.
 */
import RAPIER from "@dimforge/rapier3d-compat";
import { readFileSync, writeFileSync } from "node:fs";

/** The grip at which a glove lies as modeled (`LOOSE_GRIP` in skeleton.ts), and turns written after it. */
const LOOSE = 0.45;
const KEPT = 8;
const GIVES = 0.001;
/** Fingers of leather that are this close at rest are not kept apart. */
const TOUCH = 0.0005;
const STEPS = 2000;
const BALL_RADIUS = 0.0367;
const FIRM = 700;
/** Springs in newton metres per radian, for the three joints of a finger from the palm outward. */
const SPRING = [3.2, 1.6, 0.8];
/** The thumb is stronger than one finger, and is there first. */
const THUMB = 1.3;
const EARLY = 0.55;

const SIDES = { palm: 1, thumb: 2, fingers: 4, ball: 8, web: 16 };
const MEETS = {
  palm: SIDES.ball,
  thumb: SIDES.fingers | SIDES.ball,
  fingers: SIDES.thumb | SIDES.fingers | SIDES.ball,
  web: SIDES.ball,
  ball: SIDES.palm | SIDES.thumb | SIDES.fingers,
};
const groups = (side) => (SIDES[side] << 16) | MEETS[side];
const sideOf = (bone) => (bone === 0 ? "palm" : bone < 4 ? "thumb" : "fingers");
const smooth = (t) => t * t * (3 - 2 * t);
const xyz = ([x, y, z]) => ({ x, y, z });
const minus = (a, b) => a.map((v, i) => v - b[i]);

const [, , plan, out] = process.argv;
await RAPIER.init();

const close = ({ ball, plates, joints, apart }) => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 2400;
  world.numSolverIterations = 12;
  const still = { x: 0, y: 0, z: 0 };
  const palm = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const bodies = [
    palm,
    ...joints.map(({ at }) =>
      world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(...at)
          // The finger inside.
          .setAdditionalMassProperties(
            0.03,
            still,
            { x: 3e-5, y: 3e-5, z: 3e-5 },
            { ...still, w: 1 },
          )
          .setLinearDamping(4)
          .setAngularDamping(4)
          .setCanSleep(false),
      ),
    ),
  ];
  world.createCollider(
    RAPIER.ColliderDesc.ball(BALL_RADIUS)
      .setTranslation(...ball)
      .setCollisionGroups(groups("ball")),
    palm,
  );
  const leather = plates.flatMap(({ bone, web, points }) => {
    const from = bone ? joints[bone - 1].at : [0, 0, 0];
    const hull = RAPIER.ColliderDesc.convexHull(
      Float32Array.from(points, (v, i) => v - from[i % 3]),
    );
    if (!hull) return [];
    const side = web ? "web" : sideOf(bone);
    hull
      .setDensity(FIRM)
      .setFriction(0.5)
      .setCollisionGroups(groups(side))
      .setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
    const finger = bone ? Math.floor((bone - 1) / 3) : -1;
    return [{ side, finger, collider: world.createCollider(hull, bodies[bone]) }];
  });
  // Separate fingers of leather hold each other off too, but for pieces that are sewn or lie together at rest.
  const pieces = new Map(leather.map((piece) => [piece.collider.handle, piece]));
  const together = new Set();
  const pair = (a, b) => `${Math.min(a, b)} ${Math.max(a, b)}`;
  leather.forEach(({ finger, collider }, i) => {
    for (const other of leather.slice(i + 1)) {
      const contact = finger !== other.finger && collider.contactCollider(other.collider, TOUCH);
      if (contact) together.add(pair(collider.handle, other.collider.handle));
    }
  });
  const hooks = {
    filterContactPair: (a, b) => {
      const [one, other] = [pieces.get(a), pieces.get(b)];
      if (one && other && one.side === other.side)
        if (!apart || one.finger === other.finger || together.has(pair(a, b))) return null;
      return RAPIER.SolverFlags.COMPUTE_IMPULSE;
    },
    filterIntersectionPair: () => false,
  };
  const events = new RAPIER.EventQueue(true);
  const hinges = joints.map(({ at, open, pull }, i) => {
    const nth = i % 3;
    const parent = nth ? i : 0;
    const way = minus(pull, open);
    const axis = way.map((v) => v / Math.hypot(...way));
    const along = (turn) => turn.reduce((sum, v, k) => sum + v * axis[k], 0);
    const data = RAPIER.JointData.revolute(
      xyz(minus(at, parent ? joints[parent - 1].at : [0, 0, 0])),
      still,
      xyz(axis),
    );
    const joint = world.createImpulseJoint(data, bodies[parent], bodies[i + 1], true);
    joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    joint.setLimits(along(open) - 0.1, along(pull) * 1.3 + 0.2);
    return { joint, axis, parent, body: bodies[i + 1], thumb: i < 3, firm: SPRING[nth] * (i < 3 ? THUMB : 1), pull: along(pull) }; // prettier-ignore
  });
  const turnOf = ({ parent, body, axis }) => {
    const p = bodies[parent].rotation();
    const q = body.rotation();
    const x = p.w * q.x - p.x * q.w - p.y * q.z + p.z * q.y;
    const y = p.w * q.y + p.x * q.z - p.y * q.w - p.z * q.x;
    const z = p.w * q.z - p.x * q.y + p.y * q.x - p.z * q.w;
    const w = p.w * q.w + p.x * q.x + p.y * q.y + p.z * q.z;
    return 2 * Math.atan2(x * axis[0] + y * axis[1] + z * axis[2], w);
  };
  const deepest = () => {
    let deep = 0;
    for (const { side, collider } of leather) {
      if (side !== "thumb") continue;
      world.contactPairsWith(collider, (other) => {
        // The ball presses into the pocket, and that is as it should be.
        if (!pieces.has(other.handle)) return;
        world.contactPair(collider, other, (contact) => {
          for (let i = 0; i < contact.numContacts(); i++) deep = Math.min(deep, contact.contactDist(i)); // prettier-ignore
        });
      });
    }
    return -deep;
  };

  const run = [];
  let deep = 0;
  const start = performance.now();
  for (let n = 0; n <= STEPS; n++) {
    const t = smooth(Math.min(1, n / (STEPS * 0.6)));
    for (const { joint, thumb, firm, pull } of hinges) {
      const share = thumb ? Math.min(1, t * 2.5) : Math.max(0, (t - 1 + EARLY) / EARLY);
      joint.configureMotorPosition(pull * share, firm, firm * 0.02);
    }
    world.step(events, hooks);
    if (n % 10) continue;
    // Leather gives a little where it is pressed on leather. Moments past that are left out.
    const now = deepest();
    if (now > GIVES) continue;
    deep = Math.max(deep, now);
    run.push(hinges.map(turnOf));
  }
  const time = (performance.now() - start) / STEPS;
  const restless = Math.max(
    ...hinges.map(({ body }) => Math.hypot(...Object.values(body.angvel()))),
  );
  world.free();

  // Evenly by how far the leather moves, whatever its speed.
  const way = [0];
  for (let i = 1; i < run.length; i++)
    way.push(way[i - 1] + Math.max(...run[i].map((v, k) => Math.abs(v - run[i - 1][k]))));
  const chosen = Array.from({ length: KEPT }, (_, k) =>
    way.findIndex((v) => v >= (way.at(-1) * (k + 1)) / KEPT - 1e-9),
  );
  const quaternion = (axis, angle) =>
    [...axis.map((v) => v * Math.sin(angle / 2)), Math.cos(angle / 2)].map((v) => +v.toFixed(4));
  const opened = (turn) => {
    const angle = Math.hypot(...turn);
    return quaternion(turn.map((v) => v / angle), angle); // prettier-ignore
  };
  const report = `${leather.length} plates, ${time.toFixed(2)} ms a step, at most ${(deep * 1000).toFixed(1)} mm of leather in leather, ${restless.toFixed(2)} rad/s at the end`; // prettier-ignore
  const turns = joints.map(({ name, open }, i) => [
    name,
    [opened(open), [0, 0, 0, 1], ...chosen.map((n) => quaternion(hinges[i].axis, run[n][i]))],
  ]);
  return { report, turns: Object.fromEntries(turns) };
};

const kinds = Object.entries(JSON.parse(readFileSync(plan, "utf8")));
const grips = [
  0,
  ...Array.from({ length: KEPT + 1 }, (_, k) => +(LOOSE + ((1 - LOOSE) * k) / KEPT).toFixed(4)),
];
const result = { grips, turns: {} };
for (const [kind, glove] of kinds) {
  const { report, turns } = close(glove);
  console.log(`${kind}: ${report}`);
  result.turns[kind] = turns;
}
writeFileSync(out, `${JSON.stringify(result)}\n`);
