import type { PitchFlight, SwungBat } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS, distance, GRAVITY, HOME, yawToward } from "@blipit/scene3d/field/geometry";
import { CONTACT_Z, pitchPoint } from "@blipit/scene3d/field/strikeZone";
import { batSweetSpot, getMotionInfo, slideSeconds } from "@blipit/scene3d/motion";
import { FORCED } from "@blipit/scene3d/motion/forcedThrows";
import type { MotionName, MotionParams } from "@blipit/scene3d/motion/types";
import {
  flight,
  flightPosition,
  flightReaches,
  flightThrough,
} from "@blipit/scene3d/timeline/ballistics";
import type { Cosmetic } from "@blipit/scene3d/timeline/cosmetic";
import { cosmeticFor, personOf } from "@blipit/scene3d/timeline/cosmetic";
import { toLocal } from "@blipit/scene3d/timeline/sampling";
import type { PitchGrip } from "@blipit/scene3d/timeline/types";
import type { PitchType } from "@feat/gameplay/constants/pitchTypes";
import type {
  PitchEvent,
  PlayEvent,
  RecordedPitch,
  StealEvent,
} from "@feat/gameplay/context/playEvents";

import type { ActorDraft } from "./actorDraft";
import type { Assembly } from "./assemble";
import { giveSigns, ROW } from "./catcherSigns";
import { lobsWith } from "./lob";
import { deliveryOf } from "./pitchingForm";
import { stridesFor } from "./pitchRelease";
import { pitchSounds } from "./pitchSounds";
import {
  DAYLIGHT,
  lateness,
  LOWEST_BAT,
  meetsAfter,
  pulled,
  shapeOf,
  shownPitchOf,
  underneath,
  wasHit,
} from "./recordedPitch";
import type { ScriptDraft } from "./scriptDraft";
import { castFor, holdsRunner, HOPS_OFF_TO } from "./stage";

/** Seconds from hand to plate and extra acceleration that bends the path (arm side = +x here). */
const PITCHES: Record<PitchGrip, { time: number; bend: Vec3 }> = {
  fastball: { time: 0.43, bend: [1.2, 5, 0] },
  sinker: { time: 0.44, bend: [3, 2.5, 0] },
  cutter: { time: 0.46, bend: [-1.2, 3, 0] },
  slider: { time: 0.48, bend: [-3.5, -0.5, 0] },
  curveball: { time: 0.5, bend: [-2.2, -3, 0] },
  changeup: { time: 0.51, bend: [2.4, 0.5, 0] },
  splitter: { time: 0.5, bend: [1.8, -0.8, 0] },
};

const MITT_Z = 1.15;
/** Half the thickness of the bat where it meets the ball. */
const BARREL = 0.031;
/** How far round the ball, in radians, the bat meets one that is hit straight up or down. */
const SQUARE_TO = 1.25;
/** Middle of a mitt that rests on the ground. */
const LOWEST_MITT = 0.16;
/** Seconds from the dirt to the mitt; less than this and it is caught before it lands. */
const SHORTEST_HOP = 0.02;
/** Metres between a bunter's bat and a ball that gets by it. */
const BUNT_MISS = 0.11;

export interface Delivery {
  release: number;
  /** When the ball reaches the contact plane, and where; a ball that is hit, when it meets the bat. */
  cross: number;
  crossing: Vec3;
  /** When it reaches the mitt, if nobody hits it. */
  caught: number;
  /** Where the ball is, until then. */
  ballAt: (t: number) => Vec3;
}

/** Made up, for a pitch whose real location is not known. */
const invent = (event: PitchEvent | StealEvent, vary: Cosmetic): Vec3 => {
  const inZone = (): Vec3 => [vary.range(-0.2, 0.2), vary.range(0.55, 1.0), CONTACT_Z];
  if (event.kind === "steal") return [vary.range(-0.3, 0.3), vary.range(0.9, 1.25), CONTACT_Z];
  const missing =
    event.outcome === "ball" || (event.outcome === "swinging_strike" && vary.chance(0.6));
  if (!missing) return inZone();
  const side = vary.chance(0.5) ? 1 : -1;
  return vary.pick<Vec3>([
    [side * vary.range(0.36, 0.62), vary.range(0.5, 1.05), CONTACT_Z],
    [vary.range(-0.25, 0.25), vary.range(0.2, 0.36), CONTACT_Z],
    [vary.range(-0.25, 0.25), vary.range(1.25, 1.5), CONTACT_Z],
  ]);
};

const locate = (
  event: PitchEvent | StealEvent,
  { batterScale, vary }: { batterScale: number; vary: Cosmetic },
): Vec3 => {
  // Drawn either way, so that a known location changes nothing else about the play.
  const invented = invent(event, vary);
  return event.kind === "pitch" && event.location
    ? pitchPoint(event.location, batterScale, CONTACT_Z)
    : invented;
};

interface TakesSign {
  set: number;
  armed: number;
  vary: Cosmetic;
  event: PitchEvent | StealEvent;
  /** The pitch that is coming. */
  pitch: PitchType;
  /** When he is back on the rubber and looks in. */
  back: number;
}

/** Radians that a pitcher still turns while he takes the sign: he aims with his feet. */
const AIMS = 0.35;

/**
 * Catcher gets down and gives signs; the pitcher leans in and agrees, or shakes one off. Tells
 * whether the catcher is taken care of until the pitcher comes set.
 */
const takeSign = (
  draft: ScriptDraft,
  { set, armed, vary, back, ...coming }: TakesSign,
): boolean => {
  const pitcher = draft.get("P");
  // Nobody takes a sign with their back to the catcher.
  const earliest = Math.max(armed + 0.8, 1.5, back);
  const fits = (sign: MotionName) => set - pitcher.lasts(sign) >= earliest;
  const { event, pitch } = coming;
  const watched = Boolean(event.before.baseLayout[1]);
  // Shaking one off takes longer; without the time for it they agree at once. With somebody on
  // second it would show him which sign counts.
  const shakes = vary.chance(0.25) && !watched && fits("pitch_sign_shake");
  const motion = shakes ? "pitch_sign_shake" : "pitch_sign_nod";
  if (!fits(motion)) return false;
  const own = cosmeticFor(`signs:${event.before.gameInstanceId ?? ""}:${event.seq}`);
  // He hides the real sign in a row then, and gives none without the time for it.
  const free = Math.max(earliest, draft.get("C").idleFrom + 0.7);
  const spare = set - pitcher.lasts(motion) - free;
  const most = Math.floor(spare / ROW.quick) + 1;
  const row = !watched ? 1 : most < ROW.least ? 0 : Math.min(own.pick([3, 4, 4]), most);
  const every = row > 1 ? Math.min(ROW.slow, spare / (row - 1)) : ROW.slow;
  const reads = Math.max(0, row - 1) * every;
  const start = set - pitcher.lasts(motion) - reads;
  pitcher.play(motion, start, "pitch_set", { reads });
  return giveSigns(draft, { pitch, row, every, reads, answer: motion, start, set, vary: own });
};

const turnedFrom = (a: number, b: number): number =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Radians that a throw is turned from the way it was worked out, which is how a pitcher aims it. */
const facingOf = ({ forced, releaseVelocity }: PitchFlight, throws: "L" | "R"): number => {
  if (!forced || !releaseVelocity) return 0;
  const [x, , z] = releaseVelocity;
  const [own, , ahead] = FORCED[forced].release.velocity;
  return Math.atan2(x, z) - Math.atan2(throws === "R" ? own : -own, ahead);
};

/** How much faster his arm is than the throw was worked out with, and how far he bends to aim it. */
const forcedBy = ({ forced, releaseVelocity }: PitchFlight): { pace: number; bow: number } => {
  if (!forced || !releaseVelocity) return { pace: 1, bow: 0 };
  const { velocity } = FORCED[forced].release;
  const downward = ([x, y, z]: Vec3) => Math.atan2(-y, Math.hypot(x, z));
  return {
    pace: Math.hypot(...releaseVelocity) / Math.hypot(...velocity),
    bow: downward(releaseVelocity) - downward(velocity),
  };
};

/** Pitcher comes set and throws; catcher, umpire and batter prepare; the ball is on its way. */
export const deliver = (
  draft: ScriptDraft,
  event: PitchEvent | StealEvent,
  { assembly, vary }: { assembly: Assembly; vary: Cosmetic },
): Delivery => {
  const pitcher = draft.get("P");
  const catcher = draft.get("C");
  const runnersOn = event.before.baseLayout.some(Boolean);
  const flown = shownPitchOf(event)?.flight;
  const forced = flown?.forced && FORCED[flown.forced];
  if (forced) pitcher.throwsAlong(forced.motion);
  const motion = runnersOn ? "pitch_stretch" : deliveryOf(personOf(pitcher.track));
  const lead = getMotionInfo(motion).markers.release ?? 1.2;
  const release = assembly.ready + vary.range(0.5, 1.1) + lead;

  // Whoever turned to take a throw, back up a base or chat has to square up again.
  const set = Math.max(0, release - lead - 0.9);
  const square = Math.max(0, set - 0.8);
  let back = pitcher.arrival;
  for (const { role, yaw } of castFor(event.before)) {
    const actor = draft.actors.get(role);
    if (!actor || role === "on_deck") continue;
    // The pitcher turns round as soon as the ball is back, to have time for the sign.
    const t = Math.max(
      role === "P" ? Math.min(square, actor.idleFrom + 0.3) : square,
      actor.arrival,
    );
    const latest = role === "P" ? set : release;
    const aims = role === "P" ? yaw + (forced ? facingOf(flown!, pitcher.track.throws) : 0) : yaw;
    const turns = turnedFrom(actor.where(t).yaw, aims);
    if (turns <= (aims === yaw ? 0.12 : 0)) continue;
    const faces = actor.face(t, aims, Math.max(0.2, latest - t));
    if (role === "P" && turns > AIMS) back = faces;
  }
  const recorded = shownPitchOf(event);
  // A steal is shown on its own, with the pitch it came on.
  const kind =
    event.recorded?.flight.kind ?? ((event.kind === "pitch" && event.pitchType) || "fastball");
  const signing = takeSign(draft, { set, armed: assembly.armed, vary, event, pitch: kind, back });
  pitcher.loop("pitch_set", set);
  const letGo = recorded?.flight.releaseVelocity && recorded.flight.release;
  const strides = letGo && !forced ? stridesFor(letGo[2], pitcher.scale) : 0;
  pitcher.sync({ motion, marker: "release", at: release, then: "field_ready", strides });
  // Only once back from a throw to the mound: the way back takes steps.
  const down = Math.max(0, Math.min(assembly.ready - 0.9, set - 1.8), catcher.arrival);
  // Signs are given to the end: cut off, the hand would shoot back through the thigh.
  if (!signing) catcher.loop("catcher_crouch", Math.min(down, release - 0.8));
  draft.get("ump_plate").loop("umpire_ready", Math.max(0, assembly.ready - 0.5));
  for (const role of ["1B", "2B", "3B", "SS", "LF", "CF", "RF"] as const)
    draft.get(role).loop("field_ready", Math.max(0, release - vary.range(1, 1.5)));
  if (event.kind === "pitch" && holdsRunner(event.before)) {
    // Off the bag as soon as the pitcher is bound for home, and set before the ball gets there.
    const holder = draft.get("1B");
    const t0 = Math.max(release - 0.7, holder.idleFrom);
    const t1 = t0 + slideSeconds(distance(holder.where(t0).at, HOPS_OFF_TO));
    holder.shuffle({ t0, t1, to: HOPS_OFF_TO, yaw: yawToward(HOPS_OFF_TO, HOME) });
  }
  draft.get("batter").loop("bat_stance", Math.max(0, assembly.ready - 0.6));
  for (const role of ["runner_1", "runner_2", "runner_3"] as const)
    draft.actors.get(role)?.loop("runner_lead", Math.max(0, assembly.ready - 0.3));

  const grip: PitchGrip = kind in PITCHES ? (kind as PitchGrip) : "fastball";
  const pitch = PITCHES[grip];
  const measured = recorded?.flight;
  if (forced) pitcher.throwsByForce(forced, release, { at: flown?.release, ...forcedBy(flown!) });
  else if (measured?.release && measured.releaseVelocity)
    pitcher.letsGo({
      t: release,
      at: measured.release,
      velocity: measured.releaseVelocity,
      spin: measured.spin,
      grip,
    });
  else if (measured?.release) pitcher.reach("throwing", release, measured.release, 0.18);
  const from = measured?.release ?? pitcher.hand("throwing", release);
  const located = locate(event, { batterScale: draft.get("batter").scale, vary });
  const crossing = measured?.position ?? located;
  const arm = pitcher.track.throws === "R" ? -1 : 1;
  const bend: Vec3 = [pitch.bend[0] * arm, pitch.bend[1], pitch.bend[2]];
  // Drawn either way, so that a known speed changes nothing else about the play.
  const invented = pitch.time * vary.range(0.97, 1.03);
  const time = recorded?.flight.arrives ?? invented;
  const cross = release + time;
  const caught = release + time * ((MITT_Z - from[2]) / (CONTACT_Z - from[2]));
  const impact = recorded?.launch?.origin;
  const through =
    impact && recorded
      ? { t: cross + meetsAfter(recorded), at: impact }
      : { t: cross, at: crossing };
  // With a measured release, match both the initial velocity and the exact
  // contact point. A pitch-type curve would bend it a second time.
  const dt = through.t - release;
  const velocity = measured?.releaseVelocity;
  const acceleration = (i: number) =>
    (2 * ((through.at[i] - from[i]) / dt - (velocity?.[i] ?? 0))) / dt;
  const curve: Vec3 =
    velocity && dt > 0 ? [acceleration(0), acceleration(1) + GRAVITY, acceleration(2)] : bend;
  const end = flightThrough({ t0: release, t1: caught, from, through, spin: curve });
  const path = flight(release, caught, from, end, curve);
  if (measured?.spin) path.spin = measured.spin;
  const low = flightReaches(path, LOWEST_MITT);

  draft.passToHand("P", release, { earliest: release - lead, grip });
  let ballAt = (t: number): Vec3 => flightPosition(path, t);
  // One that the catcher goes down for belongs to the play from here on.
  if (recorded?.block) draft.fly({ ...path, t1: cross, to: flightPosition(path, cross) });
  else if (low === null) draft.fly(path);
  else {
    // Off the dirt into the mitt; one that would only just land is scooped before it does.
    const lands = flightReaches(path, BALL_RADIUS);
    const turns = Math.max(cross, lands !== null && lands < caught - SHORTEST_HOP ? lands : low);
    const at = flightPosition(path, turns);
    const mitt: Vec3 = [end[0], LOWEST_MITT, MITT_Z];
    const hop = flight(turns, caught, at, mitt);
    draft.fly({ ...path, t1: turns, to: at }, hop);
    ballAt = (t) => flightPosition(t < turns ? path : hop, t);
  }
  draft.shot({ t: 0, kind: "pitcher_close", subject: "P" });
  const met = recorded && wasHit(recorded) ? cross + meetsAfter(recorded) : null;
  pitchSounds(draft, { release, from, meets: met ?? cross });
  if (met === null) return { release, cross, crossing, caught, ballAt };
  return { release, cross: met, crossing: ballAt(met), caught, ballAt };
};

/** How loud a pitch is that only brushes the mitt. */
const GLANCES = 0.3;

/** The catcher has the mitt there as the ball gets to him. */
export const reachForPitch = (draft: ScriptDraft, at: number, mitt: Vec3): void => {
  const catcher = draft.get("C");
  const { root } = catcher.frame(at);
  catcher.sync({
    motion: "catcher_receive",
    marker: "catch",
    at,
    then: "catcher_crouch",
    target: toLocal(root, catcher.scale, mitt),
  });
  catcher.reach("glove", at, mitt, 0.22);
};

/** The pitch pops the mitt, or it glances off it when they do not `hold` it. */
export const receivePitch = (
  draft: ScriptDraft,
  { caught }: Delivery,
  { holds = true }: { holds?: boolean } = {},
): void => {
  const flightSegment = draft.ball[draft.ball.length - 1];
  const mitt = flightSegment.kind === "flight" ? flightSegment.to : ([0, 0.7, MITT_Z] as const);
  reachForPitch(draft, caught, mitt);
  if (!holds) {
    draft.drop(caught, "C");
    return draft.sound(caught, "glove_catch", mitt, GLANCES);
  }
  draft.hold(caught, "C", "glove");
  draft.sound(caught, "glove_pop", mitt, 0.9);
};

/** Plays the swing or the bunt so that the bat is at `point` at `at`. Returns when it ends. */
const bringBat = (
  draft: ScriptDraft,
  { motion, at, point }: { motion: "bat_swing" | "bat_bunt"; at: number; point: Vec3 },
): number => {
  const batter = draft.get("batter");
  const { root } = batter.frame(at);
  const target = toLocal(root, batter.scale, point);
  return batter.sync({ motion, marker: "contact", at, then: "stand", target });
};

export const swingAt = (
  draft: ScriptDraft,
  { cross, crossing }: Pick<Delivery, "cross" | "crossing">,
  options: { motion?: "bat_swing" | "bat_bunt"; miss?: number; loft?: number } = {},
): number => {
  const { motion = "bat_swing", miss = 0, loft = 0 } = options;
  // Their surfaces meet, not their middles: under a fly ball, behind a liner, over a grounder.
  const under = loft * SQUARE_TO;
  const apart = BARREL + BALL_RADIUS;
  const point: Vec3 = [
    crossing[0],
    crossing[1] + miss - Math.sin(under) * apart,
    crossing[2] + Math.cos(under) * apart,
  ];
  return bringBat(draft, { motion, at: cross, point });
};

/** Metres from the sweet spot to the handle and to the end of the barrel, as far as a ball could touch. */
const BAT = { handle: -0.45, end: 0.15 };
/** Seconds before and after the ball gets to the plate to look at, then closer around the nearest. */
const LOOKS = { before: 0.05, after: 0.035, every: 0.004, closer: 0.0005 };

/** Metres from the middle of the ball to the middle of the bat when they are closest. */
const closestCall = (
  batter: ActorDraft,
  { passes, ballAt }: { passes: number; ballAt: (t: number) => Vec3 },
): number => {
  const gapAt = (t: number): number => {
    const { pose, root } = batter.frame(t);
    const { batDir } = pose;
    const middle = batSweetSpot(pose, batter.side);
    if (!middle || !batDir) return Infinity;
    const away = toLocal(root, batter.scale, ballAt(t)).map((v, i) => v - middle[i]);
    const along = batDir.reduce((sum, v, i) => sum + v * away[i], 0);
    const nearest = Math.max(BAT.handle, Math.min(BAT.end, along));
    return Math.hypot(...away.map((v, i) => v - batDir[i] * nearest)) * batter.scale;
  };
  let closest = { t: passes, gap: Infinity };
  const look = (from: number, to: number, every: number): void => {
    for (let t = from; t <= to; t += every) {
      const gap = gapAt(t);
      if (gap < closest.gap) closest = { t, gap };
    }
  };
  look(passes - LOOKS.before, passes + LOOKS.after, LOOKS.every);
  look(closest.t - LOOKS.every, closest.t + LOOKS.every, LOOKS.closer);
  return closest.gap;
};

/** A swing that comes up empty: where it was aimed, or as far over or under as it takes to miss. */
const missWith = (
  draft: ScriptDraft,
  {
    at,
    aimed,
    passes,
    ballAt,
  }: { at: number; aimed: Vec3; passes: number; ballAt: (t: number) => Vec3 },
): number => {
  let up = aimed[1] < ballAt(passes)[1] ? -1 : 1;
  let height = aimed[1];
  let end = 0;
  for (let tries = 0; tries < 8; tries++) {
    end = bringBat(draft, { motion: "bat_swing", at, point: [aimed[0], height, aimed[2]] });
    const gap = closestCall(draft.get("batter"), { passes, ballAt });
    if (gap >= DAYLIGHT) break;
    height += up * (DAYLIGHT - gap + 0.02);
    if (up < 0 && height < LOWEST_BAT) {
      // No room under a ball in the dirt.
      up = 1;
      height = ballAt(passes)[1] + DAYLIGHT;
    }
  }
  return end;
};

/** A swing in which the bat is at a moment where the engine had it then. */
const withBat = (
  draft: ScriptDraft,
  {
    bat,
    at,
    aim,
    shape,
    recorded,
  }: { bat: SwungBat; at: number; recorded: RecordedPitch } & Pick<MotionParams, "aim" | "shape">,
): number => {
  const batter = draft.get("batter");
  const { root } = batter.frame(at);
  const local = ([x, y, z]: Vec3): Vec3 => [
    x * Math.cos(root.yaw) - z * Math.sin(root.yaw),
    y,
    x * Math.sin(root.yaw) + z * Math.cos(root.yaw),
  ];
  const direction = local(bat.direction);
  const pivot = toLocal(root, batter.scale, bat.pivot);
  // Rig grip centre is 70 mm up from the knob. The physical pivot is at 16.5 mm.
  const trial = recorded.drill && recorded.stroke;
  const gripOffset = trial ? (0.07 - 0.0165) / batter.scale : 0.07 - 0.0165 / batter.scale;
  const barrel = trial ? 0.62 / batter.scale : 0.62;
  const target = pivot.map((p, i) => p + direction[i] * (gripOffset + barrel)) as unknown as Vec3;
  const end = batter.sync({ motion: "bat_swing", marker: "contact", at, then: "stand", target });
  const omega = local(bat.angularVelocity);
  // The recording is in field metres. Carry the same changing pivot and spin
  // through impact, rather than extrapolating the final pose either way.
  const xyz = ({ x, y, z }: { x: number; y: number; z: number }): Vec3 => [x, y, z];
  const drill = trial && {
    drill: true,
    phase: wasHit(recorded) ? meetsAfter(recorded) - lateness(recorded) : 0,
    stroke: trial.map((part) => ({
      offset: part.offset,
      duration: part.duration,
      pivot: toLocal(root, batter.scale, xyz(part.pivot)),
      velocity: local(xyz(part.velocity)).map((v) => v / batter.scale) as unknown as Vec3,
      direction: local(xyz(part.direction)),
      omega: local(xyz(part.angularVelocity)),
    })),
  };
  batter.aimSwing(at, { aim, shape, impact: { pivot, direction, omega, gripOffset, ...drill } });
  return end;
};

/** The swing the engine recorded: a hit where it met the ball, a miss where and when it went by. */
export const swingAsRecorded = (
  draft: ScriptDraft,
  delivery: Delivery,
  recorded: RecordedPitch,
): number => {
  const { swing, flight: thrown } = recorded;
  const batter = draft.get("batter");
  const hands = Math.sign(batter.where(delivery.cross).at[0]);
  const motion = swing.swing === "bunt" ? "bat_bunt" : "bat_swing";
  const aim = { pull: pulled(recorded, hands), loft: underneath(recorded) };
  const shape = shapeOf(recorded);
  if (wasHit(recorded)) {
    // A bunt has no measured full swing. The outgoing spray and loft are
    // consequences of contact, not instructions for the pre-contact square.
    if (motion === "bat_bunt") return swingAt(draft, delivery, { motion });
    const bat = recorded.launch?.bat;
    if (bat) return withBat(draft, { bat, at: delivery.cross, aim, shape, recorded });
    const end = swingAt(draft, delivery, { motion, loft: underneath(recorded) });
    batter.aimSwing(delivery.cross, { aim, shape });
    return end;
  }
  const { cross, crossing, release, ballAt } = delivery;
  if (swing.swing !== true) {
    // A bunt says only that it missed: the ball goes by just under or over the bat.
    const over = thrown.spot.y < 0 ? BUNT_MISS : -BUNT_MISS;
    return bringBat(draft, {
      motion,
      at: cross,
      point: [crossing[0], crossing[1] + over, crossing[2]],
    });
  }
  // Where the bat really was, however near the ball.
  if (recorded.bat)
    return withBat(draft, { bat: recorded.bat, at: release + swing.at, shape, recorded });
  const aimed = pitchPoint(swing.aim, batter.scale, CONTACT_Z);
  return missWith(draft, { at: release + swing.at, aimed, passes: cross, ballAt });
};

/** Metres a second over a throw back to the mound from farther away than the plate. */
const THROWN_BACK = 28;

/** Whoever has it, mostly the catcher, lobs it back: he often stays down for that. */
export const returnToPitcher = (draft: ScriptDraft, event: PlayEvent, soonest: number): number => {
  const last = draft.ball[draft.ball.length - 1];
  const from = last.kind === "held" ? last.by : "C";
  if (from === "P") return soonest;
  const thrower = draft.get(from);
  const since = thrower.crouchedSince;
  const throwMotion = since === null ? "field_toss" : lobsWith(personOf(thrower.track), event);
  const release = Math.max(
    soonest,
    throwMotion === "field_toss"
      ? thrower.soonestStanding("field_toss", "release")
      : since! + thrower.markerOf(throwMotion, "release"),
  );
  const metres = distance(draft.get(from).where(release).at, draft.get("P").where(release).at);
  const arrive = release + Math.max(1, metres / THROWN_BACK);
  draft.get("P").loop("stand", Math.max(0, release - 1));
  draft.throwTo({
    from,
    to: "P",
    release,
    arrive,
    throwMotion,
    catchMotion: "field_catch_chest",
  });
  return arrive;
};
