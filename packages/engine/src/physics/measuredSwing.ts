import type { Launch, PitchFlight, SwingAnswer } from "../contract";
import { cos, keep, sin } from "../math";
import type { BatPhysics, Vector } from "./batPhysics";
import { struckWood, sweepWood } from "./batProfile";
import { add, cross, dot, launched, measured, scale, STRUCK_BALL } from "./impact";
import { pitchAtPlate, type Pitcher3D } from "./pitchFlight3d";
import type { SwingBy } from "./swing";

/** SI in field coordinates. The pivot is BAT.pivot metres from the knob.
 * Each interval starts at offset seconds from the hitter's chosen time and
 * has constant translation and spin until its end. */
export interface BatInterval {
  offset: number;
  duration: number;
  pivot: Vector;
  velocity: Vector;
  direction: Vector;
  angularVelocity: Vector;
}

function axisAt({ direction, angularVelocity }: BatInterval, seconds: number) {
  const rate = Math.sqrt(dot(angularVelocity, angularVelocity));
  if (!rate) return direction;
  const axis = scale(angularVelocity, 1 / rate);
  const c = cos(rate * seconds);
  const turned = add(scale(direction, c), cross(axis, direction), sin(rate * seconds));
  return add(turned, axis, dot(axis, direction) * (1 - c));
}

type Solver = Required<Pick<BatPhysics, "strike">>;

type Cut = Extract<SwingAnswer, { swing: true }>;

/** Supply the same measured plan for a given hitter and decision in either mode.
 * Only the collision step can see the actual pitch. No contact is inferred from
 * proximity. Undefined leaves a non-cut or unavailable plan to the caller. */
export function measuredSwing<T>(
  ...request: Parameters<typeof measuredAttempt<T>>
): Launch | null | undefined {
  return measuredAttempt(...request)?.launch;
}

/** Keep the bat at the scheduled time for the swing event. The launch
 * records the independent instant of first contact, when there is one. */
export function measuredAttempt<T>(
  flight: PitchFlight,
  pitcher: Pitcher3D,
  answer: SwingAnswer,
  by: SwingBy,
  measurements: T,
  plan: (inputs: T, by: SwingBy, cut: Cut) => readonly BatInterval[] | undefined,
  physics: Solver,
) {
  if (answer.swing !== true) return undefined;
  const path = plan(measurements, by, answer);
  if (!path?.length) return undefined;
  let end = -Infinity;
  for (const { offset, duration } of path) {
    if (!(offset >= end - Number.EPSILON && duration > 0 && Number.isFinite(offset + duration))) {
      throw new RangeError("Expected ordered, non-overlapping bat intervals");
    }
    end = offset + duration;
  }
  const late = answer.at - flight.arrives;
  const incoming = pitchAtPlate(flight, pitcher);
  const zero = path.find((part) => part.offset <= 0 && part.offset + part.duration >= 0);
  const bat = zero && {
    direction: measured(axisAt(zero, -zero.offset)),
    pivot: measured(add(zero.pivot, zero.velocity, -zero.offset)),
    angularVelocity: measured(zero.angularVelocity),
  };
  return { bat, velocity: incoming.velocity, launch: collide(path, late, incoming, physics) };
}

function collide(
  path: readonly BatInterval[],
  late: number,
  incoming: ReturnType<typeof pitchAtPlate>,
  physics: Solver,
): Launch | null {
  const { velocity, spin } = incoming;
  for (const interval of path) {
    // Same local straight-line approximation as sweptSwingAt. Never extend
    // the measured stroke beyond the available samples.
    const start = late + interval.offset;
    const first = Math.max(-0.032, start);
    const last = Math.min(0.032, start + interval.duration);
    if (last <= first) continue;
    const shift = first - start;
    const bat = {
      ...interval,
      pivot: add(interval.pivot, interval.velocity, shift),
      direction: axisAt(interval, shift),
    };
    const position = add(incoming.position, velocity, first);
    const touch = sweepWood(
      position,
      add(velocity, bat.velocity, -1),
      bat.pivot,
      bat.angularVelocity,
      (t) => axisAt(bat, t),
      last - first,
    );
    if (!touch) continue;
    const { time, normal } = touch;
    const after = first + time;
    const centre = add(incoming.position, velocity, after);
    const direction = axisAt(bat, time);
    const pivot = add(bat.pivot, bat.velocity, time);
    const point = add(touch.point, bat.velocity, time);
    const wood = struckWood(pivot, direction, bat.angularVelocity, touch);
    wood.velocity = add(wood.velocity, bat.velocity);
    const exit = physics.strike(STRUCK_BALL, { position: centre, velocity, spin }, wood);
    if (!exit) return null;
    return {
      ...launched(exit.velocity, exit.spin),
      after: keep(after, 4),
      origin: measured(centre),
      bat: {
        direction: measured(direction),
        pivot: measured(pivot),
        angularVelocity: measured(bat.angularVelocity),
        point: measured(point),
        surfaceVelocity: measured(add(touch.surfaceVelocity, bat.velocity)),
        normal: measured(normal),
      },
    };
  }
  return null;
}
