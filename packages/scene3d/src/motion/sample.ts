import type { Vec3 } from "../field/geometry";
import { packArm, unpackArm } from "./arms";
import { compileClip, type CompiledClip, localTime, sampleClip } from "./clip";
import { batCarry } from "./clips/batting";
import { GREETING } from "./clips/celebrating";
import { RUN_CATCH } from "./clips/fieldAir";
import { CARRYING, POURING, PULLING, PUSHING } from "./clips/groundsWork";
import type { AuthoredClip, ClipContext, ContactKind, MotionExit } from "./clips/shared";
import { finishFrame, type Frame, placeArm, reachGoal } from "./frame";
import { contactOf, type Footfall, gaitFrame, type Journey, planFootfalls, WALK } from "./gait";
import { mirrorPose, mirrorVec } from "./pose";
import { applyReach, ballPoint, leanInto, palmPoint, solePoint } from "./reach";
import { RECORDED_STRIDES } from "./recorded/people";
import { CLIPS, GAITS, isLocomotion, type LocomotionName } from "./registry";
import { BAT, REST_SKELETON } from "./skeleton";
import { solveTorso } from "./solver";
import { swungByForce as practiceSwing } from "./swings/practice";
import { swungByForce } from "./swings/real";
import type {
  BodyPose,
  GetMotionInfo,
  MotionInfo,
  MotionMarker,
  MotionName,
  MotionParams,
  SampleMotion,
} from "./types";
import {
  add,
  addScaled,
  axisAngle,
  clamp,
  length,
  lerp,
  mix,
  normalize,
  rotate,
  scale,
  smooth,
  sub,
} from "./vec";

/** Styles are quantized so a whole roster shares a small set of compiled clips. */
const STYLE_STEPS = 16;
/** Above the sternum, receive the ball with both hands raised. Metres on the reference player. */
const UPPER_CHEST = 1.35;
interface ReadyClip extends CompiledClip<AuthoredClip> {
  /** Contact point at the marker with no target. */
  contact?: Vec3;
  /** For the latest ball swung at: how far the hips go out to it and how much the back bends. */
  lean?: { key: string; hips: Vec3; bend: number };
}
/** The way to first base differs by hand; everything else is mirrored after it is sampled. */
export const ONE_SIDED: ReadonlySet<MotionName> = new Set<MotionName>([
  "bat_drop_run",
  "bat_bunt_run",
]);
const cache = new Map<string, ReadyClip>();
/** Hardly two slides or rows of signs are alike, so only the latest are kept. */
const SLIDES_KEPT = 32;
const slideCache = new Map<string, ReadyClip>();
/** No two pitchers throw alike either: room for both teams' staffs, set, windup and stretch. */
const PITCHES_KEPT = 96;
const pitchCache = new Map<string, ReadyClip>();

/** To the next twentieth of a second or metre, so that movements that are alike share a clip. */
const twentieth = (seconds: number): number => Math.round(seconds * 20) / 20;
const stepSigns = (signs: MotionParams["signs"]): MotionParams["signs"] =>
  signs?.map(({ at, fingers, shown }) => ({
    at: twentieth(at),
    fingers,
    shown: twentieth(shown),
  }));

/** Halves, so every swing in a game comes from a small set too. */
const stepAim = (aim: MotionParams["aim"]): MotionParams["aim"] => {
  const step = (v: number): number => Math.round(clamp(v, -1, 1) * 2) / 2 + 0;
  return aim && { pull: step(aim.pull), loft: step(aim.loft) };
};

/** Whoever means to go up or down at all goes at least most of the way, or nobody could tell. */
const PLAIN_TO_SEE = 0.75;
/** Quarters again. In between a finish and a level one the arms would have to cross the chest. */
const stepShape = (shape: number | undefined): number | undefined => {
  if (!shape) return shape;
  const share = Math.round(Math.min(1, Math.abs(shape)) * 4) / 4;
  return Math.sign(shape) * Math.max(PLAIN_TO_SEE, share);
};
const SHAPED = new Set<ClipName>(["bat_swing", "bat_recover"]);

/** Any slide to the next 5 cm or hundredth, in the authored frame. */
const stepSlide = ({ slide, side }: MotionParams): MotionParams["slide"] => {
  if (!slide) return undefined;
  const mirror = side === "L" ? -1 : 1;
  const step = (v: number, by: number): number => Math.round(v / by) * by + 0;
  return {
    x: step(slide.x * mirror, 0.05),
    z: step(slide.z, 0.05),
    yaw: step(slide.yaw * mirror, 0.02),
    // Never longer than asked for: whatever follows is already timed.
    seconds: Math.floor(slide.seconds / 0.04 + 1e-6) * 0.04,
    ...(slide.upright && { upright: true }),
  };
};

const TURN_STEP = Math.PI / 12;
/** To the next 15 degrees, in the authored frame; whoever plans one turns the body by the rest. */
const stepTurn = ({ turn = 0, side }: MotionParams): number =>
  Math.round(((side === "L" ? -1 : 1) * turn) / TURN_STEP) * TURN_STEP + 0;

const heightOf = ([, y]: Vec3): ClipContext["level"] =>
  y < 0.5 ? "shins" : y < 0.68 ? "knees" : "chest";

type ClipName = Exclude<MotionName, LocomotionName>;
const PITCHES = new Set<ClipName>([
  "pitch_sign_nod",
  "pitch_sign_shake",
  "pitch_set",
  "pitch_windup",
  "pitch_stretch",
]);
const DELIVERIES = new Set<ClipName>(["pitch_windup", "pitch_stretch"]);
/** Those that otherwise come up ready to throw. */
const KEEPS = new Set<ClipName>(["field_ground", "field_backhand"]);
/** Those whose target is how far the body goes sideways, instead of something to touch or watch. */
const GOES_ASIDE = new Set<ClipName>(["catcher_block"]);
const clipFor = (name: ClipName, params: MotionParams, target?: Vec3): ReadyClip => {
  const slides = name === "field_shuffle";
  const wanted = slides ? 0.5 : clamp(params.style ?? 0.5, 0, 1);
  const style = Math.round(wanted * STYLE_STEPS) / STYLE_STEPS;
  const far = target !== undefined && target[0] < 0 && !GOES_ASIDE.has(name);
  const aim = name === "bat_swing" ? stepAim(params.aim) : undefined;
  const shape = SHAPED.has(name) ? stepShape(params.shape) : undefined;
  const slide = slides ? stepSlide(params) : undefined;
  const way = slide && Object.values(slide).map((v) => Number(v).toFixed(2));
  const turn = name === "field_pivot" ? stepTurn(params) : undefined;
  const level = name === "catcher_receive" && target ? heightOf(target) : undefined;
  const aside = GOES_ASIDE.has(name) ? twentieth(target?.[0] ?? 0) : undefined;
  const running = params.running && name === "field_backhand";
  const clear = params.clear && name === "catcher_throw";
  const keeps = params.keeps && KEEPS.has(name);
  const form = PITCHES.has(name) ? params.form : undefined;
  const strides = DELIVERIES.has(name) ? Math.round((params.strides ?? 0) * 20) / 20 : 0;
  const signs = name === "catcher_signs" ? stepSigns(params.signs) : undefined;
  const given = signs?.map(
    ({ at, fingers, shown }) => `${fingers}@${at.toFixed(2)}+${shown.toFixed(2)}`,
  );
  const reads = name === "pitch_sign_nod" ? twentieth(params.reads ?? 0) : undefined;
  const height =
    name === "field_catch_chest"
      ? (params.height ?? 0) >= UPPER_CHEST
        ? UPPER_CHEST
        : undefined
      : name.startsWith("rail_") || name === "bucket_pour"
        ? Math.round((params.height ?? 1) * 50) / 50
        : undefined;
  const side = ONE_SIDED.has(name) ? params.side : "R";
  const id = `${name}|${running}|${clear}|${keeps}|${style}|${side}|${far}|${aim?.pull}|${aim?.loft}|${shape}|${way}|${turn}|${level}|${aside}|${height}|${given}|${reads}|${strides}|${form && Object.values(form).map((v) => v.toFixed(2))}`;
  const kept = slides || signs ? slideCache : form ? pitchCache : cache;
  let ready = kept.get(id);
  if (!ready) {
    const context: ClipContext = {
      style,
      side,
      target: far ? [-1, 0, 0] : undefined,
      aim,
      shape,
      slide,
      running,
      clear,
      keeps,
      turn,
      level,
      aside,
      height,
      signs,
      reads,
      form,
      strides,
    };
    ready = compileClip(CLIPS[name](context));
    const { reach, markers } = ready.clip;
    if (reach) {
      const pose = finishFrame(sampleClip(ready, markers[reach.marker] ?? 0));
      ready.contact = contactPoint(pose, reach.with);
    }
    kept.set(id, ready);
    const most = kept === slideCache ? SLIDES_KEPT : kept === pitchCache ? PITCHES_KEPT : Infinity;
    if (kept.size > most) kept.delete([...kept.keys()][0]);
  }
  return ready;
};

/** Contact points of a pose authored right-handed. */
const contactPoint = (pose: BodyPose, kind: ContactKind): Vec3 => {
  if (kind === "glove" || kind === "throwing") return ballPoint(pose, kind);
  if (kind === "handL") return palmPoint(pose, "l");
  if (kind === "footL" || kind === "footR") return solePoint(pose, kind === "footL" ? "l" : "r");
  return batPoint(pose) ?? pose.handL;
};

const batPoint = (pose: BodyPose): Vec3 | null => {
  if (!pose.batDir) return null;
  const grip = add(addScaled(pose.handL, pose.handDirL, 0.088), scale(pose.palmL, 0.03));
  return addScaled(grip, pose.batDir, BAT.sweetSpot);
};

/** 0 → 1 → 0 around the contact, exactly 1 at it. */
const window = (t: number, at: number, before: number, after: number): number =>
  t < at ? smooth(1 - (at - t) / before) : smooth(1 - (t - at) / after);

/** Hands carry part of a high or low pitch, the barrel's angle the rest. */
const aimBat = (frame: Frame, delta: Vec3, w: number): Frame => {
  if (!frame.bat || w <= 0) return frame;
  const dir = normalize(frame.bat.dir);
  const goal = add(addScaled(frame.bat.grip, dir, BAT.sweetSpot), scale(delta, w));
  const grip = add(frame.bat.grip, scale([delta[0] * 0.7, delta[1] * 0.5, delta[2] * 0.6], w));
  const aimed = normalize(sub(goal, grip));
  const drop = clamp(-delta[1], -0.35, 0.45) * w;
  return {
    ...frame,
    bat: { ...frame.bat, dir: aimed, grip: addScaled(goal, aimed, -BAT.sweetSpot) },
    pelvis: add(frame.pelvis, [delta[0] * 0.3 * w, -drop * 0.32, delta[2] * 0.15 * w]),
    // Low pitches are reached by bending over the plate, not by dropping the arms alone.
    chestRot: [
      frame.chestRot[0],
      frame.chestRot[1] + Math.max(0, drop) * 0.45,
      frame.chestRot[2] + drop * 0.45,
    ],
  };
};

/** The top hand sets a slightly raised barrel. Bend the knees for height
 * instead of rotating the barrel below that hand on a low bunt. */
const aimBunt = (frame: Frame, delta: Vec3, w: number): Frame => {
  if (!frame.bat || w <= 0) return frame;
  const drop = clamp(-delta[1], -0.16, 0.55) * w;
  const [yaw, pitch, roll] = frame.chestRot;
  return {
    ...frame,
    bat: { ...frame.bat, grip: addScaled(frame.bat.grip, delta, w) },
    pelvis: add(frame.pelvis, [delta[0] * 0.3 * w, -drop * 0.48, delta[2] * 0.15 * w]),
    chestRot: [yaw, pitch + Math.max(0, drop) * 0.36, roll],
  };
};

/** Seconds before and after contact over which the body goes out to a pitch and comes back. */
const LEAN = [0.42, 0.4] as const;
/** Farthest the hips go out, metres; beyond it a batter falls over, so a bat chasing a pitch misses. */
const OFF_BALANCE = 0.2;

/**
 * The hand by the knob carries the bat, and is the first to run out of arm on outside pitches.
 * What the body has to add at contact is spread over the whole swing, or it would lurch.
 */
const leaning = (
  ready: ReadyClip,
  frame: Frame,
  { t, delta, aim }: { t: number; delta: Vec3; aim: typeof aimBat },
) => {
  const { contact = 0 } = ready.clip.markers;
  const share = window(t, contact, ...LEAN);
  if (share <= 0) return frame;
  const key = delta.join();
  if (ready.lean?.key !== key) {
    const pose = finishFrame(aim(sampleClip(ready, contact), delta, 1));
    const { pelvis, chestRot } = leanInto(pose, "l", { both: true });
    const [x, y, z] = sub(pelvis, pose.pelvis);
    const k = Math.min(1, OFF_BALANCE / Math.max(1e-6, Math.hypot(x, z)));
    ready.lean = { key, hips: [x * k, y * k, z * k], bend: chestRot[1] - pose.chestRot[1] };
  }
  const { hips, bend } = ready.lean;
  const [yaw, pitch, roll] = frame.chestRot;
  return {
    ...frame,
    pelvis: addScaled(frame.pelvis, hips, share),
    chestRot: [yaw, pitch + bend * share, roll],
  } satisfies Frame;
};

/** The measured bat drives both hands near contact. Outside that short
 * interval the authored windup and follow-through still drive the body. */
const throughImpact = (frame: Frame, params: MotionParams, seconds: number): Frame => {
  const { impact } = params;
  if (!impact || !frame.bat || Math.abs(seconds) >= 0.045) return frame;
  const { pivot, direction, omega, gripOffset } = impact;
  const spin = axisAngle(normalize(omega), length(omega) * seconds);
  const axis = rotate(spin, direction);
  const grip = addScaled(pivot, axis, gripOffset);
  const side = (v: Vec3) => (params.side === "L" ? mirrorVec(v) : v);
  const weight = smooth((0.045 - Math.abs(seconds)) / 0.035);
  return {
    ...frame,
    bat: {
      ...frame.bat,
      dir: normalize(mix(frame.bat.dir, side(axis), weight)),
      grip: mix(frame.bat.grip, side(grip), weight),
    },
  };
};

const sampleAuthored = (name: ClipName, time: number, params: MotionParams, target?: Vec3) => {
  const ready = clipFor(name, params, target);
  const t = localTime(ready.clip, time);
  let frame = sampleClip(ready, t);
  if (GOES_ASIDE.has(name)) return finishFrame(frame);
  const { reach, markers } = ready.clip;
  if (!reach || !target || !ready.contact)
    return finishFrame(!reach && target ? watching(frame, target) : frame);
  const w = window(t, markers[reach.marker] ?? 0, reach.before, reach.after);
  const delta = sub(target, ready.contact);
  if (reach.with === "bat") {
    const aim = name === "bat_bunt" ? aimBunt : aimBat;
    const aimed = aim(leaning(ready, frame, { t, delta, aim }), delta, w);
    return finishFrame(throughImpact(aimed, params, t - (markers.contact ?? 0)));
  }
  if (reach.with === "glove" || reach.with === "throwing") {
    const pose = finishFrame(frame);
    return applyReach(
      pose,
      reach.with,
      add(ballPoint(pose, reach.with), scale(delta, w)),
      w > 0 ? 1 : 0,
    );
  }
  // Slides: the whole body travels a little more or less, so the foot or hand meets the bag.
  const limit = Math.min(1, 0.6 / Math.max(1e-6, length(delta)));
  const k = t < (markers[reach.marker] ?? 0) ? w : 1;
  const move = scale([delta[0], 0, delta[2]], limit * k);
  frame = {
    ...frame,
    pelvis: add(frame.pelvis, move),
    footL: { ...frame.footL, ball: add(frame.footL.ball, move) },
    footR: { ...frame.footR, ball: add(frame.footR.ball, move) },
  };
  return finishFrame(frame);
};

const mixRow = (a: number[], b: number[], w: number): number[] => a.map((v, i) => lerp(v, b[i], w));

/** Eyes on the ball while the legs go another way: the head turns, the shoulders help a little. */
const watching = (frame: Frame, [x, y, z]: Vec3): Frame => {
  const aside = clamp(Math.atan2(x, z), -1.35, 1.35);
  const [yaw, pitch, roll] = frame.chestRot;
  return {
    ...frame,
    look: [12 * Math.sin(aside), y, 12 * Math.cos(aside)],
    chestRot: [yaw + aside * 0.25, pitch, roll],
  };
};

/**
 * Whoever carries something full gives with the arm, so that it goes up and down less than the body
 * does with the steps, and still enough for the balls in a bucket to rattle. This is how much of the
 * way the hand goes along with the body.
 */
const SHAKEN = 0.6;
let steadyHand: Vec3 | null = null;
const carriedLevel = (frame: Frame): Frame => {
  const torso = solveTorso(frame, REST_SKELETON);
  const { wrist } = placeArm(torso, "r", CARRYING);
  steadyHand ??= sampleMotion("bucket_hold", 0, { side: "R" }).handR;
  const armR = reachGoal(torso, "r", mix(steadyHand, wrist, SHAKEN), CARRYING);
  return { ...frame, armR, gripR: 1 };
};

const sampleLocomotion = (name: LocomotionName, t: number, params: MotionParams, target?: Vec3) => {
  const gait = GAITS[name];
  const speed = params.speed ?? gait.speed;
  const frame = gaitFrame(gait, {
    travelled: params.travelled ?? speed * t,
    speed,
    style: params.style ?? 0.5,
    footfalls: params.footfalls,
    turning: params.turning,
    way: params.way,
  });
  if (name === "bat_walk") {
    const { pelvis } = frame;
    const armL = unpackArm(mixRow(packArm(frame.armL), packArm(batCarry.armL), 0.75));
    const pose = finishFrame({ ...frame, pelvis, armL, gripL: 1 });
    // Held near the balance point with the barrel trailing down and forward.
    return { ...pose, batDir: normalize(batCarry.dir) as Vec3 };
  }
  if (name === "walk_greet") {
    const armR = unpackArm(mixRow(packArm(frame.armR), packArm(GREETING.arm), GREETING.held));
    return finishFrame({ ...frame, armR, gripR: 0.05 });
  }
  if (name === "bucket_walk" || name === "bucket_jog") return finishFrame(carriedLevel(frame));
  if (name === "crew_pull" || name === "crew_cart" || name === "crew_carry") {
    const held = name === "crew_pull" ? PULLING : CARRYING;
    const { armL, armR } = name === "crew_cart" ? PUSHING : { armL: frame.armL, armR: held };
    return finishFrame({
      ...frame,
      armL,
      armR,
      gripR: 1,
      ...(name === "crew_cart" && { gripL: 1 }),
    });
  }
  if (name === "crew_chalk") {
    const { pelvisRot: hips, chestRot: chest } = frame;
    return finishFrame({
      ...frame,
      pelvisRot: [hips[0], hips[1] + 12, hips[2]],
      chestRot: [chest[0], chest[1] + 14, chest[2]],
      look: [0.9, 0, 1.2],
      armL: POURING,
      gripL: 1,
    });
  }
  if (name !== "field_catch_run") return finishFrame(target ? watching(frame, target) : frame);
  const up = window(t, RUN_CATCH.catch, 0.34, 0.36);
  const { height = Infinity } = params;
  const low = height < RUN_CATCH.below;
  const reaches = low ? RUN_CATCH.lowAt(height) : RUN_CATCH.armL;
  const armL = unpackArm(mixRow(packArm(frame.armL), packArm(reaches), up));
  const look: Vec3 = target ?? RUN_CATCH.look;
  const eyes = low ? height : Math.max(1.5, look[1]) + 1;
  const pose = finishFrame({
    ...frame,
    armL,
    look: [look[0], eyes, look[2] + 2],
  });
  if (!target) return pose;
  return applyReach(pose, "glove", target, window(t, RUN_CATCH.catch, 0.26, 0.3));
};

/**
 * The steps of a walk, jog or run between two times, for `MotionParams.footfalls`. `distanceAt` is
 * the same running total that is passed as `travelled`. Empty for motions that stay in place.
 * `touches` are distances at which a foot has to come down, `rise` high, as on a bag.
 */
export const planMotionSteps = (
  name: MotionName,
  distanceAt: (t: number) => number,
  journey: Journey,
): Footfall[] => (isLocomotion(name) ? planFootfalls(GAITS[name], distanceAt, journey) : []);

/** Metres the body goes on over each of these steps before the foot leaves the ground. */
export const stepContacts = (name: MotionName, falls: readonly Footfall[]): number[] =>
  isLocomotion(name) ? falls.map((_, n) => contactOf(GAITS[name], falls, n)) : [];

/** The way ahead as someone who does everything the other way round sees it. */
const mirrorWay = ({ way, turning }: MotionParams): Pick<MotionParams, "way" | "turning"> => ({
  turning: turning && -turning,
  way:
    way &&
    ((ahead) => {
      const { x, z, yaw } = way(ahead);
      return { x: -x, z, yaw: -yaw };
    }),
});

/** A measured drill follows its own stroke even when the optional picture table is loaded. */
const swung = (name: ClipName, t: number, params: MotionParams, target?: Vec3): BodyPose => {
  const today = sampleAuthored(name, t, params, target);
  if (name !== "bat_swing" || !target || !params.impact) return today;
  const { contact = 0 } = clipFor(name, params, target).clip.markers;
  const entry = (from: number) => sampleAuthored(name, contact + from, params, target);
  return params.impact.drill
    ? practiceSwing(today, t - contact, params, entry)
    : swungByForce(today, t - contact, target, params, entry);
};

export const sampleMotion: SampleMotion = (name, t, params) => {
  const mirrored = params.side === "L";
  const target = params.target && mirrored ? mirrorVec(params.target) : params.target;
  const pose = isLocomotion(name)
    ? sampleLocomotion(name, t, mirrored ? { ...params, ...mirrorWay(params) } : params, target)
    : swung(name, t, params, target);
  return mirrored ? mirrorPose(pose) : pose;
};

export const getMotionInfo: GetMotionInfo = (name, params): MotionInfo => {
  if (isLocomotion(name)) {
    if (name === "field_catch_run") {
      return { duration: RUN_CATCH.duration, loop: false, markers: { catch: RUN_CATCH.catch } };
    }
    const { stride, speed } = GAITS[name];
    // A recorded walk is never the same twice in a row.
    const strides = GAITS[name] === WALK ? RECORDED_STRIDES : 1;
    return { duration: (strides * stride) / speed, loop: true, markers: {} };
  }
  const { clip } = clipFor(name, { ...params, side: params?.side ?? "R" });
  const { duration, loop, markers, runsOn } = clip;
  return { duration, loop, markers: { ...markers }, ...(runsOn && { runsOn }) };
};

/** Reaching with these moves the whole body; a glove or a throwing arm reaches by itself. */
const CARRIES = new Set<ContactKind>(["footL", "footR", "handL"]);

/** How far a motion has carried the actor when it ends; the next motion starts from there. */
export const getMotionExit = (name: MotionName, params: MotionParams): MotionExit => {
  if (isLocomotion(name)) return { x: 0, z: 0, yaw: 0 };
  const target = params.target && params.side === "L" ? mirrorVec(params.target) : params.target;
  const { clip, contact } = clipFor(name, params, target);
  const exit = clip.exit ?? { x: 0, z: 0, yaw: 0 };
  let { x, z } = exit;
  if (target && contact && clip.reach && CARRIES.has(clip.reach.with)) {
    const delta = sub(target, contact);
    const limit = Math.min(1, 0.6 / Math.max(1e-6, length(delta)));
    x += delta[0] * limit;
    z += delta[2] * limit;
  }
  return params.side === "L" ? { x: -x, z, yaw: -exit.yaw } : { x, z, yaw: exit.yaw };
};

const MARKER_CONTACT: Partial<Record<MotionMarker, ContactKind>> = {
  release: "throwing",
  catch: "glove",
  contact: "bat",
};

/** Where the ball, bat, glove or foot is at a marker, in the actor's frame at the start. */
export const getMotionPoint = (
  name: MotionName,
  marker: MotionMarker,
  params: MotionParams,
): Vec3 | null => {
  const time = getMotionInfo(name, params).markers[marker];
  if (time === undefined) return null;
  const mirrored = params.side === "L";
  const pose = sampleMotion(name, time, params);
  const authored = mirrored ? mirrorPose(pose) : pose;
  let kind = MARKER_CONTACT[marker];
  if (!kind && !isLocomotion(name)) {
    const { reach, touch } = clipFor(name, params).clip;
    if (reach?.marker === marker) kind = reach.with;
    else if (marker === "touch") kind = touch;
  }
  const point = contactPoint(authored, kind ?? "footL");
  return mirrored ? mirrorVec(point) : point;
};

/** Sweet spot of the held bat. */
export const batSweetSpot = (pose: BodyPose, bats: "L" | "R"): Vec3 | null => {
  if (bats === "R") return batPoint(pose);
  const point = batPoint(mirrorPose(pose));
  return point && mirrorVec(point);
};
