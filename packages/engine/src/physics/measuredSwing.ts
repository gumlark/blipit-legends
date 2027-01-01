import type { Launch, PitchFlight, SwingAnswer } from "../contract";
import { cos, keep, sin } from "../math";
import type { BatPhysics, BatTouch, Vector } from "./batPhysics";
import {
  add,
  BAT,
  cross,
  dot,
  freeBat,
  launched,
  measured,
  RADIUS,
  scale,
  STRUCK_BALL,
  WOOD,
} from "./impact";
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

type Solver = Required<Pick<BatPhysics, "sweepSphereCapsule" | "strike">>;

/** In the frame translating with the handle the capsule only rotates. */
function firstTouch(
  physics: Solver,
  bat: BatInterval,
  position: Vector,
  velocity: Vector,
  duration: number,
) {
  const { pivot, direction, angularVelocity } = bat;
  const along = (at: number) => add(pivot, direction, at - BAT.pivot);
  const sphere = { position, velocity: add(velocity, bat.velocity, -1), radius: RADIUS };
  let first: BatTouch | undefined;
  for (const [lo, hi, radius] of WOOD) {
    const touch = physics.sweepSphereCapsule({
      duration,
      sphere,
      capsule: { start: along(lo), end: along(hi), radius, pivot, angularVelocity },
    });
    if (touch.status === "hit" && (!first || touch.time < first.time)) first = touch;
  }
  return first;
}

type Cut = Extract<SwingAnswer, { swing: true }>;

/** Supply the same measured plan for a given hitter and decision in either mode.
 * Only the collision step can see the actual pitch. No contact is inferred from
 * proximity. Undefined leaves a non-cut or unavailable plan to the caller. */
export function measuredSwing<T>(
  flight: PitchFlight,
  pitcher: Pitcher3D,
  answer: SwingAnswer,
  by: SwingBy,
  measurements: T,
  plan: (inputs: T, by: SwingBy, cut: Cut) => readonly BatInterval[] | undefined,
  physics: Solver,
): Launch | null | undefined {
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
    const touch = firstTouch(physics, bat, position, velocity, last - first);
    if (!touch) continue;
    const { time, normal } = touch;
    const after = first + time;
    const centre = add(incoming.position, velocity, after);
    const direction = axisAt(bat, time);
    const pivot = add(bat.pivot, bat.velocity, time);
    const point = add(touch.point, bat.velocity, time);
    const spot = BAT.pivot + dot(add(point, pivot, -1), direction);
    const wood = freeBat(pivot, direction, bat.angularVelocity, spot);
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
