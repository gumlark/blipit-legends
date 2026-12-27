import type { PitchFlight, SwingAnswer } from "../contract";
import { clamp, cos, keep, radians, sin } from "../math";
import type { Dice } from "../random";
import type { BatPhysics, BatTouch } from "./batPhysics";
import { add, BAT, cross, dot, measured, RADIUS, rebound, scale, SWEET } from "./impact";
import { pitchAtPlate, type Pitcher3D, plate } from "./pitchFlight3d";
import type { SwingBy, SwingResult } from "./swing";

/** Batting grip ends at 20 cm. Three overlapping sections approximate the taper. */
const BARREL = 0.033;
const WOOD = [
  [0.56, BAT.length - BARREL, BARREL],
  [0.38, 0.56, 0.024],
  [0.215, 0.38, 0.015],
] as const;
const DRIVE = { balanced: 0, patient: 0, power: 1.3, contact: -0.5, aggressive: 0.2 };
const MPH = 0.44704;
type Cut = Extract<SwingAnswer, { swing: true }>;

/** A rigid swing in the hitting zone. This function only knows the hitter's own read. */
export const planBat = (
  swing: Cut,
  { batter, side, strategy, strikes, protect }: SwingBy,
  dice: Dice,
  height?: number,
) => {
  const across = side === "R" ? 1 : -1;
  const aim = plate(swing.aim, height);
  // A hitter reaches about a ball and a half outside the zone, and aims just under the centre.
  aim.x = clamp(aim.x, -0.37, 0.37);
  aim.y = Math.max(0.22, aim.y - 0.015);
  const shorter = protect ? 3.3 : strikes === 2 ? 0.45 : 0;
  // A shorter swing gives more control of the barrel. Each physical input gets its own
  // pitch-keyed draw. Replaying the same pitch uses exactly the same swing.
  const precision = protect ? 0.7 : strategy === "contact" ? 0.9 : strategy === "power" ? 1.1 : 1;
  const spread = precision * (1 - batter.contact * 0.009);
  const vary = (key: string) => spread * clamp(dice.normal(key), -3, 3);
  const speed = clamp(
    72 * MPH + batter.power * 0.18 + DRIVE[strategy] - shorter + 1.6 * vary("batSpeed"),
    22,
    39,
  );
  const rate = speed / (SWEET - BAT.pivot);
  const attack = radians(10 + 4 * vary("attack"));
  const tilt = radians(30 - clamp(swing.aim.y, -1.5, 1.5) * 6 + 3.25 * vary("batTilt"));
  const turn = radians(4 - across * swing.aim.x * 6 + 9 * vary("batHeading"));
  const along = { x: across * cos(tilt), y: -sin(tilt) * cos(attack), z: -sin(tilt) * sin(attack) };
  const forward = { x: 0, y: sin(attack), z: -cos(attack) };
  const direction = (offset: number) => {
    const angle = turn + rate * offset;
    return add(scale(along, cos(angle)), forward, sin(angle));
  };
  const pivot = add(add(aim, forward, -(BARREL + RADIUS)), direction(0), BAT.pivot - SWEET);
  const angularVelocity = scale(cross(along, forward), rate);
  return { pivot, angularVelocity, direction, rate };
};

export const sweptSwingAt = (
  flight: PitchFlight,
  swing: Cut,
  by: SwingBy,
  dice: Dice,
  physics: BatPhysics,
  pitcher: Pitcher3D = { throws: "R", movement: 0 },
): SwingResult => {
  const late = swing.at - flight.arrives;
  if (Math.abs(late) > 0.08 || Math.abs(swing.aim.x) > 3 || Math.abs(swing.aim.y) > 3)
    return { hit: "miss" };
  const { pivot, angularVelocity, direction, rate } = planBat(
    swing,
    by,
    dice,
    pitcher.batterHeightCm,
  );
  const incoming = pitchAtPlate(flight, pitcher);
  const { velocity } = incoming;
  // Only the arc through the plate is a swing. Do not wrap a late bat back through a full turn.
  const first = Math.max(-0.032, late - radians(75) / rate);
  const last = Math.min(0.032, late + radians(75) / rate);
  if (last <= first) return { hit: "miss" };
  const position = add(incoming.position, velocity, first);
  const axis = direction(first - late);
  const along = (x: number) => add(pivot, axis, x - BAT.pivot);
  let touch: BatTouch | undefined;
  let radius = BARREL;
  for (const [lo, hi, r] of WOOD) {
    const contact = physics.sweepSphereCapsule({
      duration: last - first,
      sphere: { position, velocity, radius: RADIUS },
      capsule: { start: along(lo), end: along(hi), radius: r, pivot, angularVelocity },
    });
    if (contact.status === "hit" && (!touch || contact.time < touch.time)) {
      touch = contact;
      radius = r;
    }
  }
  // An unresolved tangent is not evidence that the ball changed course.
  if (!touch) return { hit: "miss" };
  const atContact = direction(first - late + touch.time);
  const spot = BAT.pivot + dot(add(touch.point, pivot, -1), atContact);
  const launch = rebound(incoming, touch, spot, radius);
  if (!launch) return { hit: "miss" };
  const after = first + touch.time;
  const centre = add(incoming.position, velocity, after);
  launch.origin = [keep(centre.x, 4), keep(Math.max(RADIUS, centre.y), 4), keep(centre.z, 4)];
  launch.after = keep(after, 4);
  launch.bat = {
    direction: measured(atContact),
    pivot: measured(pivot),
    angularVelocity: measured(angularVelocity),
    point: measured(touch.point),
    surfaceVelocity: measured(touch.surfaceVelocity),
    normal: measured(touch.normal),
  };
  const { angle, spray } = launch;
  if (Math.abs(spray) > 45 && (angle < 25 || Math.abs(spray) > 100))
    return { hit: "foul", deflection: launch };
  return { hit: "ball", launch };
};
