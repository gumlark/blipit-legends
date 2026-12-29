/** Swings from simulated games, as the engine asked about them, so that a trial isn't about a few picked ones. */
import { SeasonTally, testSetup } from "@blipit/engine/testing";

import type { BatPhysics, Vector } from "../../../packages/engine/src/physics/batPhysics";
import { add, BAT, dot, RADIUS, rebound, scale } from "../../../packages/engine/src/physics/impact";
import { loadGamePhysics } from "../../../src/features/gameplay/engineAdapter/physics";

type Query = Parameters<BatPhysics["sweepSphereCapsule"]>[0];

/** A pitch and a swing from the first moment to the last. Lengths in m, times in s, angles in rad. */
export interface Swing {
  seconds: number;
  ball: { position: Vector; velocity: Vector; spin: Vector };
  /** Where the hands hold the bat, which way it points at first, and how it turns about them. */
  hands: Vector;
  axis: Vector;
  turning: Vector;
  sections: Query[];
}

export interface Hit {
  after: number;
  /** Metres from the knob. */
  spot: number;
  velocity: Vector;
  spin: Vector;
}

/** The engine asks about the three sections of the wood in this order. */
const RADII = [0.033, 0.024, 0.015];

export const realSwings = async (games: number) => {
  const physics = await loadGamePhysics();
  const swings: Swing[] = [];
  let open: Query[] = [];
  const listening: BatPhysics = {
    ...physics,
    sweepSphereCapsule: (query) => {
      const { capsule, sphere } = query;
      const part = RADII.indexOf(capsule.radius);
      const turns = dot(capsule.angularVelocity, capsule.angularVelocity) > 0;
      if (turns && sphere.radius === RADIUS && part === open.length) open.push(query);
      if (open.length === 3) {
        const along = add(capsule.end, capsule.start, -1);
        const n = swings.length;
        swings.push({
          seconds: query.duration,
          // The query leaves the spin out. These are usual pitches: a rising fastball, then a curve.
          ball: {
            position: sphere.position,
            velocity: sphere.velocity,
            spin: n % 3 ? { x: -220, y: 60, z: 30 } : { x: 230, y: -80, z: 40 },
          },
          hands: capsule.pivot,
          axis: scale(along, 1 / Math.sqrt(dot(along, along))),
          turning: capsule.angularVelocity,
          sections: open,
        });
        open = [];
      }
      return physics.sweepSphereCapsule(query);
    },
  };
  const tally = new SeasonTally();
  for (let seed = 9001; seed < 9001 + games; seed++) tally.play(testSetup(seed), listening);
  return { physics, swings };
};

const DEG = Math.PI / 180;

/** What the game does today: a sweep for each section, then our own formula for the blow. */
export const today = (physics: BatPhysics, swing: Swing): Hit | null => {
  let first: { time: number; hit: Hit } | null = null;
  for (const query of swing.sections) {
    const touch = physics.sweepSphereCapsule(query);
    if (touch.status !== "hit" || (first && first.time <= touch.time)) continue;
    // Turned about the hands by the time of the touch.
    const rate = Math.sqrt(dot(swing.turning, swing.turning));
    const forward = scale(crossed(swing.turning, swing.axis), 1 / rate);
    const angle = rate * touch.time;
    const axis = add(scale(swing.axis, Math.cos(angle)), forward, Math.sin(angle));
    const spot = BAT.pivot + dot(add(touch.point, swing.hands, -1), axis);
    const out = rebound(swing.ball, touch, spot, query.capsule.radius);
    if (!out) continue;
    const [up, side] = [out.angle * DEG, out.spray * DEG];
    first = {
      time: touch.time,
      hit: {
        after: touch.time,
        spot,
        velocity: {
          x: out.speed * Math.cos(up) * Math.sin(side),
          y: out.speed * Math.sin(up),
          z: -out.speed * Math.cos(up) * Math.cos(side),
        },
        spin: { x: out.spin![0], y: out.spin![1], z: out.spin![2] },
      },
    };
  }
  return first && first.hit;
};

export const crossed = (a: Vector, b: Vector): Vector => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
