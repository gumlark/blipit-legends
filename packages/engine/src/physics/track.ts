import type { Ballpark, BallPath, BallPoint, GroundSpot } from "../contract";
import { clamp } from "../math";
import { ballAt, throwTime, TICKS } from "./ball";
import type { Vector } from "./batPhysics";
import { environmentImpact, GROUND_OF } from "./environment";
import { distance } from "./field";
import { add, dot, RADIUS, scale } from "./impact";
import { airAt } from "./pitchFlight3d";

const STEP = TICKS / 10;
const DT = STEP / TICKS;
const G = 9.81;
const AIR = airAt(22.2);
const drag = (speed: number) => AIR * speed * (0.34 + 0.106 * clamp((40 - speed) / 22, 0, 1));

const FRICTION = GROUND_OF.grass.friction;
/** Share of its speed at which the underside of a hopping ball turns. */
const SLIDING = 0.7;

/** Project along the visible tangent. Infer vertical lift from observed curvature
 * only. Unknown side spin, wind and bad hops must show up before players adjust.
 * https://pubmed.ncbi.nlm.nih.gov/7725104/ */
export const forecastBall = (
  path: BallPath,
  tick: number,
  mode: "batted" | "loose" | "thrown",
  park?: Ballpark,
  target?: GroundSpot,
): BallPath => {
  const { startTick } = path;
  const since = tick - startTick;
  const now = ballAt(path, tick);
  const points: BallPoint[] = [[since, now.x, now.height, now.z]];
  const seen = now.landed ? path.lands : null;
  let lands = seen;
  let leaves: BallPath["leaves"] = null;
  // Until there are two observations the thrower's intended target is all we have.
  // Nor does anybody see so soon how much its spin holds a throw up.
  const isFresh = mode === "thrown" && !!path.spins && seen === null && since < STEP * 2;
  if (since <= 0 || since === seen || (isFresh && target)) {
    if (mode === "thrown" && (since <= 0 || isFresh) && target) {
      lands = Math.max(0, since) + TICKS * throwTime(distance([now.x, now.z], target), 34);
      points.push([lands, target[0], 0, target[1]]);
    }
    return { startTick, points, lands: lands ?? STEP, leaves };
  }
  const back = Math.min(STEP, since - (seen ?? 0));
  const prev = ballAt(path, tick - back);
  const dt = back / TICKS;
  let v = {
    x: (now.x - prev.x) / dt,
    y: (now.height - prev.height) / dt,
    z: (now.z - prev.z) / dt,
  };
  let p = { x: now.x, y: now.height, z: now.z };
  let lift = 0;
  // A throw or a dropped ball that Rapier moved slows down and rolls like a batted one.
  const batted = mode === "batted" || path.spins !== undefined;
  // A ball already skimming the turf is closer to rolling than to a new, spinless ball on each hop.
  // While it hops it still slides, so it will slow down some more once it stays down.
  const grips = seen === null ? 0 : batted && now.height > 0 ? SLIDING : 1;
  let spin = { x: (grips * v.z) / RADIUS, y: 0, z: (-grips * v.x) / RADIUS };
  if (batted && !now.landed && since >= STEP * 2) {
    const before = ballAt(path, tick - 2 * STEP);
    const ay = (now.height - 2 * prev.height + before.height) / (DT * DT);
    const speed = Math.sqrt(dot(v, v));
    const flat = Math.sqrt(v.x * v.x + v.z * v.z);
    // Lift bound from the same air model as the actual ball.
    if (flat > 0) lift = clamp((ay + G + drag(speed) * v.y) / (AIR * speed * flat), -0.45, 0.45);
  }
  const change = (v: Vector) => {
    const speed = Math.sqrt(dot(v, v));
    const flat = Math.sqrt(v.x * v.x + v.z * v.z);
    const turn = lift * AIR * speed;
    const loss = (batted ? drag(speed) : 0) + (flat > 0 ? (turn * v.y) / flat : 0);
    return {
      x: -loss * v.x,
      y: -G - (batted ? drag(speed) * v.y : 0) + turn * flat,
      z: -loss * v.z,
    };
  };
  // The observed secant measures velocity halfway through the sample.
  if (p.y > 0) v = add(v, change(v), dt / 2);
  else v.y = 0;
  for (let step = 1; step <= 24 / DT; step++) {
    const at = since + step * STEP;
    const rolling = p.y === 0 && v.y === 0;
    let next: Vector;
    if (rolling) {
      const speed = Math.sqrt(dot(v, v));
      // Friction brakes a sliding ball and turns it, two and a half times as fast, until it grips.
      const slip = batted ? speed - RADIUS * Math.sqrt(spin.x * spin.x + spin.z * spin.z) : 0;
      const slide = slip > 0.1 * speed ? Math.min(FRICTION * G * DT, slip / 3.5) : 0;
      const loss = (slide || (batted ? 4.2 : 5) * DT) + (batted ? drag(speed) * speed * DT : 0);
      if (speed <= loss) break;
      const turned = (speed - slip + 2.5 * slide) / (speed * RADIUS);
      if (slide) spin = { x: turned * v.z, y: 0, z: -turned * v.x };
      next = scale(v, 1 - loss / speed);
    } else next = add(v, change(v), DT);
    const to = add(p, add(v, next), DT / 2);
    const hit = environmentImpact({
      from: p,
      to,
      velocity: next,
      spin,
      landed: lands !== null,
      park,
    });
    if (hit) {
      const moment = at - (1 - hit.fraction) * STEP;
      const { x, y, z } = hit.position;
      if (moment > points[points.length - 1]![0]) points.push([moment, x, y, z]);
      lands ??= moment;
      if (hit.how === "fence" || hit.how === "bounce" || hit.how === "foul") {
        leaves = { tick: startTick + Math.ceil(moment), how: hit.how };
        break;
      }
      v = hit.velocity;
      spin = hit.spin;
      lift = 0;
      p = add(hit.position, v, (1 - hit.fraction) * DT);
      p.y = Math.max(0, p.y);
    } else {
      p = to;
      v = next;
    }
    if (at > points[points.length - 1]![0]) points.push([at, p.x, p.y, p.z]);
  }
  return { startTick, points, lands: lands ?? points[points.length - 1]![0], leaves };
};
