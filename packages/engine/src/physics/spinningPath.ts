import type { BallPath, BallPoint, Launch, Weather } from "../contract";
import { clamp, cos, hypot, keep, radians, sin } from "../math";
import type { Vector } from "./batPhysics";
import { environmentImpact } from "./environment";
import { alongLine, isFair, LEG } from "./field";
import { add, dot, RADIUS, scale } from "./impact";
import { acceleration, airAt } from "./pitchFlight3d";

const vector = ([x, y, z]: readonly [number, number, number]): Vector => ({ x, y, z });
export const ROLL = 4.2;
const DT = 1 / 100;
// High popups can still be hopping after fourteen seconds. Bound a pathological ricochet.
const MAX_STEPS = 24 / DT;

/** The drag coefficient of a hit ball. It rises as the ball slows into the transition range. */
export const dragOf = (speed: number): number => 0.34 + 0.106 * clamp((40 - speed) / 22, 0, 1);

export const velocityOf = ({ speed, angle, spray }: Launch): Vector => {
  const [up, side] = [radians(angle), radians(spray)];
  const across = speed * cos(up);
  return { x: across * sin(side), y: speed * sin(up), z: -across * cos(side) };
};

/** A collision launch carries the ball's spin through the air, ground and wall. */
export const spinningPath = (
  launch: Launch,
  startTick: number,
  weather: Weather | undefined,
  ticks: number,
): BallPath => {
  let velocity = velocityOf(launch);
  // Contact records the centre. A path uses clearance under the ball, zero at a hop.
  let position = vector(launch.origin ?? [0, 0.9, 0]);
  if (launch.origin) position.y = Math.max(0, position.y - RADIUS);
  const [windX, windZ] = weather?.wind ?? [0, 0];
  const air = {
    spin: vector(launch.spin!),
    windX,
    windZ,
    densityFactor: airAt(weather?.celsius ?? 22.2),
  };
  const points: BallPoint[] = [[0, position.x, position.y, position.z]];
  const spins: NonNullable<BallPath["spins"]> = [[0, ...launch.spin!]];
  // A hop or a carom changes the spin instantaneously. During the rolling
  // phase sample the no-slip angular velocity at the cadence of the path.
  const recordSpin = (tick: number, spin: Vector) => {
    const previous = spins[spins.length - 1]!;
    if (tick <= previous[0]) spins.pop();
    spins.push([tick, spin.x, spin.y, spin.z]);
  };
  const recordRoll = (tick: number) =>
    recordSpin(tick, { x: velocity.z / RADIUS, y: 0, z: -velocity.x / RADIUS });
  let fair = false;
  let lands: number | null = null;
  let leaves: BallPath["leaves"] = null;
  const mark = (tick: number) => {
    if (tick > points[points.length - 1]![0])
      points.push([tick, keep(position.x, 3), keep(position.y, 3), keep(position.z, 3)]);
  };

  for (let step = 1; step <= MAX_STEPS; step++) {
    const tick = step * DT * ticks;
    if (position.y <= 0 && velocity.y === 0) {
      const speed = hypot(velocity.x, velocity.z);
      if (speed <= ROLL * DT) {
        if (
          !leaves &&
          !fair &&
          alongLine(position.x, position.z) < LEG &&
          !isFair([position.x, position.z])
        )
          leaves = { tick: startTick + Math.ceil(tick), how: "foul" };
        mark(tick);
        recordSpin(tick, { x: 0, y: 0, z: 0 });
        break;
      }
      velocity = scale(velocity, 1 - (ROLL * DT) / speed);
    } else {
      const speed = Math.sqrt(dot(velocity, velocity));
      velocity = add(velocity, acceleration(velocity, position.y, air, dragOf(speed)), DT);
    }
    let left = DT;
    // After first contact even the rest of this 10 ms step can reach a second surface.
    for (let part = 0; left > 0 && part < 3; part++) {
      const to = add(position, velocity, left);
      if (leaves) {
        position = to;
        break;
      }
      const hit = environmentImpact({
        from: position,
        to,
        velocity,
        spin: air.spin,
        landed: lands !== null,
        fair,
        park: weather?.park,
      });
      const end = hit?.position ?? to;
      if (
        hit?.how === "rebound" ||
        ((lands !== null || hit?.how === "hop") && alongLine(end.x, end.z) >= LEG)
      )
        fair = true;
      if (!hit) {
        position = to;
        break;
      }
      left *= 1 - hit.fraction;
      position = hit.position;
      const at = tick - left * ticks;
      mark(at);
      if (hit.how === "fence" || hit.how === "bounce" || hit.how === "foul") {
        leaves = { tick: startTick + Math.ceil(at), how: hit.how };
        // Keep drawing the airborne ball beyond the wall. It can no longer be fielded.
        if (hit.how === "bounce" || position.y <= 0)
          return { startTick, points, spins, lands: lands ?? at, leaves };
      } else {
        lands ??= at;
        velocity = hit.velocity;
        air.spin = hit.spin;
        if (position.y <= 0 && velocity.y === 0) recordRoll(at);
        else recordSpin(at, hit.spin);
      }
    }
    if (leaves && position.y <= 0) {
      position.y = 0;
      mark(tick);
      break;
    }
    if (step % 10 === 0) {
      mark(tick);
      if (position.y <= 0 && velocity.y === 0) recordRoll(tick);
    }
  }
  return { startTick, points, spins, lands: lands ?? points[points.length - 1]![0], leaves };
};
