import type { Launch, PitchFlight, SwingAnswer, SwungBat } from "../contract";
import { atan2, clamp, cos, hypot, keep, PI, radians, sin } from "../math";
import type { Dice } from "../random";
import type { BatPhysics, BatTouch, Vector } from "./batPhysics";
import {
  add,
  BARREL,
  BAT,
  cross,
  dot,
  freeBat,
  launched,
  measured,
  RADIUS,
  rebound,
  scale,
  STRUCK_BALL,
  SWEET,
  WOOD,
} from "./impact";
import { pitchAtPlate, type Pitcher3D, plate } from "./pitchFlight3d";
import { powerLoft, type SwingBy, type SwingResult } from "./swing";
import { outsideBy } from "./umpire";

/** Metres past the wood within which a ball still brushes it: seams stand up, and leather gives. */
const BRUSH = 0.005;
/** Degrees a ball may be turned by the bat and still go into the catcher's glove. */
const TIPS = 12;
const DRIVE = { balanced: 0, patient: 0, power: 1.3, contact: -0.5, aggressive: 0.2 };
/**
 * An average hitter's bat, m/s at the sweet spot. The computer's hitters meet the ball so well that
 * it would leave too hard at the 72 mph of the majors. Whoever swings by hand gets all of it.
 */
const USUAL_SPEED = { computer: 69.2 * 0.44704, byHand: 72 * 0.44704 };
/** Metres below its middle that a hitter aims at the ball. */
const UNDER = 0.008;
type Cut = Extract<SwingAnswer, { swing: true }>;

/** A rigid swing in the hitting zone. This function only knows the hitter's own read. */
export const planBat = (swing: Cut, by: SwingBy, dice: Dice, height?: number) => {
  const { batter, side, strategy, strikes, protect, byHand } = by;
  const across = side === "R" ? 1 : -1;
  const aim = plate(swing.aim, height);
  // A hitter reaches about a ball and a half outside the zone, and aims just under the center.
  aim.x = clamp(aim.x, -0.37, 0.37);
  aim.y = Math.max(0.22, aim.y - UNDER);
  const shorter = protect ? 3.3 : strikes === 2 ? 0.45 : 0;
  // A shorter swing gives more control of the barrel. Each physical input gets its own
  // pitch-keyed draw. Replaying the same pitch uses exactly the same swing.
  const attacking = strategy === "power" && !byHand;
  const precision = protect
    ? 0.7
    : strategy === "contact"
      ? 0.9
      : attacking
        ? 1.22
        : strategy === "power"
          ? 1.1
          : 1;
  const spread = precision * (1 - batter.contact * 0.009);
  const vary = (key: string) => spread * clamp(dice.normal(key), -3, 3);
  const speed = clamp(
    USUAL_SPEED[byHand ? "byHand" : "computer"] +
      batter.power * 0.18 +
      (attacking ? 0.9 : DRIVE[strategy]) -
      shorter +
      1.6 * vary("batSpeed"),
    22,
    39,
  );
  const rate = speed / (SWEET - BAT.pivot);
  const attack = radians(10 + (swing.shape?.loft ?? powerLoft(by)) + 4 * vary("attack"));
  const tilt = radians(30 - clamp(swing.aim.y, -1.5, 1.5) * 6 + 3.25 * vary("batTilt"));
  // Reach is measured from the batter's own aim, never the pitch's final location.
  const reach = byHand ? 0 : clamp(outsideBy(swing.aim), 0, 0.6);
  const turn = radians(4 - across * swing.aim.x * 6 + (9 + 12 * reach) * vary("batHeading"));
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

/** The bat at the moment of the swing, for a picture of it. A miss has one too, however late. */
export const swungBat = (...swing: Parameters<typeof planBat>): SwungBat => {
  const { pivot, angularVelocity, direction } = planBat(...swing);
  return {
    direction: measured(direction(0)),
    pivot: measured(pivot),
    angularVelocity: measured(angularVelocity),
  };
};

/** A ball that only brushed the bat goes on the way it came, a little slower. */
const brushed = ({
  position,
  velocity,
  spin,
}: Record<"position" | "velocity" | "spin", Vector>): Launch => {
  const { x, y, z } = velocity;
  const flat = hypot(x, z);
  return {
    speed: keep(hypot(flat, y) * 0.9, 2),
    angle: keep((atan2(y, flat) * 180) / PI, 2),
    spray: keep((atan2(x, -z) * 180) / PI, 2),
    origin: measured(position),
    spin: measured(spin),
  };
};

/** Did the bat hardly turn it, so that it still goes into the catcher's glove? */
const goesOn = ({ x, y, z }: Vector, { angle, spray }: Launch): boolean => {
  const [up, side] = [radians(angle), radians(spray)];
  const same = x * cos(up) * sin(side) + y * sin(up) - z * cos(up) * cos(side);
  return same > cos(radians(TIPS)) * hypot(hypot(x, y), z);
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
  const sweep = ([lo, hi, r]: (typeof WOOD)[number], extra = 0) =>
    physics.sweepSphereCapsule({
      duration: last - first,
      sphere: { position, velocity, radius: RADIUS + extra },
      capsule: { start: along(lo), end: along(hi), radius: r, pivot, angularVelocity },
    });
  for (const wood of WOOD) {
    const r = wood[2];
    const contact = sweep(wood);
    if (contact.status === "hit" && (!touch || contact.time < touch.time)) {
      touch = contact;
      radius = r;
    }
  }
  // An unresolved tangent is not evidence that the ball changed course.
  if (!touch)
    return WOOD.some((wood) => sweep(wood, BRUSH).status === "hit")
      ? { hit: "tip", deflection: brushed(incoming) }
      : { hit: "miss" };
  const atContact = direction(first - late + touch.time);
  const after = first + touch.time;
  const centre = add(incoming.position, velocity, after);
  const blow = () => {
    const spot = BAT.pivot + dot(add(touch.point, pivot, -1), atContact);
    if (!physics.strike) return rebound(incoming, touch, spot, radius);
    const left = physics.strike(
      STRUCK_BALL,
      { position: centre, velocity, spin: incoming.spin },
      freeBat(pivot, atContact, angularVelocity, spot),
    );
    return left && launched(left.velocity, left.spin);
  };
  const launch = blow();
  if (!launch) return { hit: "miss" };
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
  return classifyLaunch(velocity, launch);
};

export const classifyLaunch = (velocity: Vector, launch: Launch | null): SwingResult => {
  if (!launch) return { hit: "miss" };
  const { angle, spray } = launch;
  if (goesOn(velocity, launch)) return { hit: "tip", deflection: launch };
  if (Math.abs(spray) > 45 && (angle < 25 || Math.abs(spray) > 100))
    return { hit: "foul", deflection: launch };
  return { hit: "ball", launch };
};
