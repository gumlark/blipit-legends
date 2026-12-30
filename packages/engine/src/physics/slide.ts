import type { Bag, FielderNow, GroundSpot, RunnerNow, Weather } from "../contract";
import { clamp, hypot } from "../math";
import type { Dice } from "../random";
import { TICKS } from "./ball";
import { BASE_HALF, BASE_MIDDLE, fromBase, reachesBase, reachOver, wayTo } from "./bases";
import type { BatPhysics } from "./batPhysics";
import { BAG_AT, LEG } from "./field";
import { slideFriction } from "./surface";

type Slide = NonNullable<RunnerNow["slide"]>;

// 18-inch bags. Project the 17-inch plate to the approach plane.
// https://www.mlb.com/glossary/rules/base-sizes
const size = (bag: Bag) => (bag === 4 ? 17 : 18) * 0.0254;
const radius = (kind: Slide["kind"]) => (kind === "head" ? 0.043 : 0.055);
const front = (bag: Bag, kind: Slide["kind"]) => size(bag) / 2 + radius(kind);
// BAG_AT is the outside corner of first. A running shoe reaches its
// near edge at the same separation as a feet-first slide.
export const FIRST_TOUCH = LEG + wayTo(1, 1).along - front(1, "feet");
/** The shoe is on first but the stride has not yet reached the turn. */
export const crossingFirst = (r: Readonly<RunnerNow>, along = r.along) =>
  r.from === 0 && r.touched === 1 && along >= FIRST_TOUCH && along < LEG;
const dt = 1 / TICKS;

/** Preserve the base path's scalar coordinate for forces and running order.
 * A slide past a bag can never earn progress on the next leg. */
export const slideAlong = (slide: Slide) =>
  slide.bag * LEG +
  (slide.phase === "enter"
    ? slide.way *
      Math.min(0, slide.offset - front(slide.bag, slide.kind) + wayTo(slide.bag, slide.way).along)
    : 0);

/** Hand or shoe centre, measured along the inbound line even past the base.
 * A retreat back to first approaches from second, never from home. */
export const slidePoint = ({ bag, way, offset, lateral, kind }: Slide): GroundSpot => {
  const [x, z] = BASE_MIDDLE[bag];
  const { dx, dz } = wayTo(bag, way);
  const along = offset - front(bag, kind);
  return [x + dx * along - dz * lateral, z + dz * along + dx * lateral];
};

/** Where the way to a base runs, seen from the base's middle: along the foul line, or right at it. */
export const lineBeside = (bag: Bag, way: 1 | -1): number => -wayTo(bag, way).across;

/** Commit to a particular line while the throw is still live. Effort and foot
 * placement vary, never a draw for whether the runner will be safe. */
export const beginSlide = (
  runner: RunnerNow,
  bag: Bag,
  way: 1 | -1,
  tick: number,
  steal: boolean,
  defender: GroundSpot | undefined,
  weather: Weather | undefined,
  dice: Dice,
  body?: BatPhysics["body"],
): Slide | undefined => {
  const speed = way * runner.pace;
  const to = wayTo(bag, way);
  // To the middle of the base.
  const gap = (bag * LEG - runner.along) * way + to.along;
  if (speed <= 0 || gap < 0.75 || gap > speed * 0.38) return;
  const style = dice.chance("slideKind", runner.id, bag);
  const head = way < 0 ? 0.88 : steal ? 0.59 : bag === 4 ? 0.15 : 0.25;
  const kind = style < head ? "head" : style > (bag === 4 ? 0.64 : 0.82) ? "hook" : "feet";
  const friction = slideFriction(weather, BAG_AT[bag]);
  const drag = 9.81 * friction * (kind === "hook" ? 1.15 : kind === "head" ? 1.04 : 1);
  const entry = gap - front(bag, kind);
  // Leave enough energy to get there without another stride.
  if (gap > speed * (kind === "hook" ? 0.38 : 0.35) || speed * speed <= 2 * drag * (entry + 0.12))
    return;
  const [x, z] = BASE_MIDDLE[bag];
  const across = defender ? (defender[1] - z) * to.dx - (defender[0] - x) * to.dz : 0;
  const side =
    Math.abs(across) > 0.05
      ? -Math.sign(across)
      : dice.chance("slideSide", runner.id, bag) < 0.5
        ? 1
        : -1;
  // Tuning parameters for lateral accuracy and capacity to brace. A late
  // start and poor traction reduce control. Player speed already reflects fatigue.
  const late = clamp(1 - gap / (speed * 0.35), 0, 1);
  // Seen from third, home plate is far narrower on its foul side than any base.
  const narrow = Math.min(1, to.reaches(side) / BASE_HALF);
  const aim = (kind === "hook" ? 0.145 : kind === "head" ? 0.072 : 0.038) * side * narrow;
  const error =
    (0.046 + late * 0.025 + (0.4 - friction) * 0.12) * dice.normal("slideAim", runner.id, bag);
  // Headfirst slides brace with the hands, outside the measured leg action.
  const support = kind === "head" ? 18 : (body?.brace ?? 18);
  const brace = clamp(support + 3 * dice.normal("slideBrace", runner.id, bag) - 4 * late, 10, 25);
  return {
    kind,
    way,
    bag,
    start: tick,
    phase: "enter",
    offset: -entry,
    lateral: lineBeside(bag, way),
    speed,
    entry,
    aim: clamp(aim + error, -0.45, 0.45),
    drag,
    brace,
  };
};

/** When the leading limb touches the base, as a share of `seconds`. */
const touches = (
  physics: BatPhysics,
  slide: Slide,
  dx: number,
  dz: number,
  seconds: number,
): number | undefined => {
  const way = wayTo(slide.bag, slide.way);
  const when = reachesBase(
    physics,
    slide.bag,
    {
      from: slidePoint(slide),
      velocity: [(way.dx * dz - way.dz * dx) / seconds, (way.dz * dz + way.dx * dx) / seconds],
      radius: radius(slide.kind),
    },
    seconds,
  );
  return when === undefined ? undefined : clamp(when / seconds, 0, 1);
};

/** Metres straight on. More than any base is long, so that it is past all of it. */
const PAST = 1;
/** The offset at which a limb that slides straight on leaves the far side of the base. */
const farSide = (physics: BatPhysics, slide: Slide): number => {
  const beyond = { ...slide, offset: front(slide.bag, slide.kind) + PAST };
  const back = touches(physics, beyond, 0, -2 * PAST, 1);
  if (back !== undefined) return beyond.offset - back * 2 * PAST;
  // A cast that only grazes a corner can come back empty, and once in 100,000 any other.
  return fromBase(slidePoint(slide), slide.bag) <= reachOver(slide.bag, radius(slide.kind))
    ? Infinity
    : slide.offset;
};

/** Where a defender's shoe is, who reaches for the middle of the base with it.
 * Standing stretch and stride gain are tunable lengths in metres. */
const shoe = (at: GroundSpot, bag: Bag, f: FielderNow): GroundSpot => {
  const [x, z] = BASE_MIDDLE[bag];
  const dx = at[0] - x,
    dz = at[1] - z;
  const reach = f.skid ? 0 : 0.48 + 0.2 * Math.min(1, hypot(f.vx, f.vz) / Math.max(1, f.speed));
  const left = 1 - reach / Math.max(0.001, reach, hypot(dx, dz));
  return [x + dx * left, z + dz * left];
};

const onBase = (at: GroundSpot, bag: Bag) => fromBase(at, bag) <= reachOver(bag, radius("feet"));
export const planted = (at: GroundSpot, bag: Bag, f: FielderNow) =>
  !f.lunge && !f.pocket && onBase(shoe(at, bag, f), bag);

/** Gather before forcing a runner. Ignore a foot on the bag earlier in the
 * tick if it left before possession. */
export const plantTime = (
  physics: BatPhysics,
  bag: Bag,
  holder: FielderNow,
  previous: GroundSpot,
  possession: number,
): number => {
  if (holder.lunge || holder.pocket) return Infinity;
  const end: GroundSpot = [holder.x, holder.z];
  const start: GroundSpot = [
    previous[0] + (end[0] - previous[0]) * possession,
    previous[1] + (end[1] - previous[1]) * possession,
  ];
  const from = shoe(start, bag, holder);
  if (onBase(from, bag)) return possession;
  if (possession >= 1) return Infinity;
  const to = shoe(end, bag, holder);
  const dx = to[0] - from[0],
    dz = to[1] - from[1];
  // Not even straight at it does the shoe get there on this step.
  if (fromBase(from, bag) > radius("feet") + hypot(dx, dz)) return Infinity;
  const seconds = reachesBase(
    physics,
    bag,
    { from, velocity: [dx * TICKS, dz * TICKS], radius: radius("feet") },
    dt,
  );
  return seconds === undefined
    ? Infinity
    : possession + (1 - possession) * clamp(seconds * TICKS, 0, 1);
};

/** Fractions are local to this tick, for the same clock as possession and tags. */
interface Step {
  arrival?: number;
  lost?: number;
  finished?: boolean;
}

const approach = (slide: Slide, physics: BatPhysics, tick: number): Step => {
  const returning = slide.phase === "return";
  let dx: number, dz: number;
  if (returning) {
    // Reach for the centre. The first edge actually struck protects the runner.
    const z = front(slide.bag, slide.kind) - slide.offset;
    const part = Math.min(1, (2.6 * dt) / hypot(slide.lateral, z));
    dx = -slide.lateral * part;
    dz = z * part;
    slide.speed = dz * TICKS;
  } else {
    const after = Math.max(0, slide.speed - slide.drag * dt);
    dz = ((slide.speed + after) * dt) / 2;
    slide.speed = after;
    // A hook travels around the sweep before the foot turns back in.
    const progress = clamp(1 + (slide.offset + dz) / slide.entry, 0, 1);
    const arc = slide.kind === "hook" ? 0.82 * Math.sign(slide.aim) * progress * (1 - progress) : 0;
    // He runs along the foul line, or from second with the middle of it, and slides over from there.
    const line = lineBeside(slide.bag, slide.way);
    dx = line + progress * (slide.aim - line) + arc - slide.lateral;
  }
  // Home plate is widest before its middle, and a corner of it can lie nearer than its front.
  const near = returning || slide.offset + dz >= -0.15;
  const hit = near ? touches(physics, slide, dx, dz, dt) : undefined;
  slide.offset += dz * (hit ?? 1);
  slide.lateral += dx * (hit ?? 1);
  if (hit === undefined) {
    const past = !returning && slide.offset > 0;
    // He has gone by, or he has come to rest in front of a slanted side of the plate.
    if (past && (!slide.speed || touches(physics, slide, 0, PAST, 1) === undefined))
      slide.phase = "miss";
    return {};
  }
  const at = tick - 1 + hit;
  if (slide.contact === undefined) slide.contact = at;
  else slide.retouch = at;
  slide.phase = "held";
  // The braced leg or arm absorbs part of the forward impulse. A hand has
  // less purchase than a planted shoe, especially near a rounded corner.
  const rim = clamp((Math.abs(slide.lateral) - 0.15) / 0.13, 0, 1);
  const retained = slide.kind === "head" ? 0.57 : slide.kind === "hook" ? 0.54 : 0.51;
  slide.speed = returning || slide.bag === 4 ? 0 : slide.speed * (retained + 0.1 * rim);
  return { arrival: hit };
};

/** Friction continues beyond first touch. Running the bag out from under
 * the lead limb opens a tag window until contact is re-established. */
export const moveSlide = (slide: Slide, physics: BatPhysics, tick: number): Step => {
  if (slide.phase === "enter" || slide.phase === "return") return approach(slide, physics, tick);
  const held = slide.phase === "held";
  const after = Math.max(0, slide.speed - (slide.drag + slide.brace * (held ? 1 : 0.7)) * dt);
  const travel = ((after + slide.speed) * dt) / 2;
  slide.speed = after;
  const start = slide.offset;
  slide.offset += travel;
  if (held) {
    const back = farSide(physics, { ...slide, offset: start });
    if (start <= back && slide.offset > back) {
      const lost = (back - start) / travel;
      slide.lost = tick - 1 + lost;
      slide.phase = "over";
      return { lost };
    }
    if (!after && tick - (slide.retouch ?? slide.contact ?? slide.start) >= 2)
      return { finished: true };
  } else if (!after) {
    slide.phase = "return";
  }
  return {};
};
