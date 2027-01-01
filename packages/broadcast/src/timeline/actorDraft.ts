import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { distance, yawToward } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import type { ForcedThrow } from "@blipit/scene3d/motion";
import type { IdleKind } from "@blipit/scene3d/motion";
import {
  ballPoint,
  getMotionExit,
  getMotionInfo,
  getMotionPoint,
  planIdle,
  turnSeconds,
} from "@blipit/scene3d/motion";
import type { Physique } from "@blipit/scene3d/motion/physique";
import type { MotionMarker, MotionName, MotionParams } from "@blipit/scene3d/motion/types";
import { add } from "@blipit/scene3d/motion/vec";
import { personOf, styleOf } from "@blipit/scene3d/timeline/cosmetic";
import type { ActorFrame, HandKind } from "@blipit/scene3d/timeline/sampling";
import {
  bodyAt,
  handPoint,
  isLocomotion,
  sampleActor,
  sampleRoot,
  turnBy,
} from "@blipit/scene3d/timeline/sampling";
import type {
  ActorRole,
  ActorSegment,
  ActorTrack,
  ReachConstraint,
} from "@blipit/scene3d/timeline/types";

import { outOfReach } from "./comesDown";
import { formOf } from "./pitchingForm";
import type { Release } from "./pitchRelease";
import { releaseOf } from "./pitchRelease";
import { offsetBy, travel } from "./route";

export const FOREVER = 1e6;
/** Everybody shakes with the right hand, whichever one he throws with. */
const RIGHT_HANDED: ReadonlySet<MotionName> = new Set(["handshake", "walk_greet"]);
const ORIGIN: Vec3 = [0, 0, 0];

export interface Placement {
  at: GroundPoint;
  yaw: number;
}

export interface ActorOptions extends Placement {
  role: ActorRole;
  team: 0 | 1 | null;
  playerId: string | null;
  /** Batting side for batters, throwing hand for everyone else. */
  side: "L" | "R";
  throws?: "L" | "R";
  equipment: ActorTrack["equipment"];
  idle: MotionName;
}

/** Seconds that the mitt takes to close on a ball on the ground. */
const MITT_CLOSES = 0.1;

interface MarkedMotion {
  motion: MotionName;
  marker: MotionMarker;
  at: number;
  then?: MotionName;
  target?: Vec3;
  /** Straight out of a run, with its speed. */
  running?: boolean;
  /** Out of the way of a batter on the throwing side. */
  clear?: boolean;
  /** Radians to the left between where the ball comes from and where it goes. */
  turn?: number;
  /** Height of a catch in metres, relative to the reference body for chest catches. */
  height?: number;
  /** Metres farther down the mound that a throw takes the pitcher. */
  strides?: number;
  /** Seconds of the motion that are left out at its start, for somebody who gets there late. */
  late?: number;
  /** Recorded time to finish getting up before a carry. */
  recoverBy?: number;
}

interface Move {
  t0: number;
  t1: number;
  via: GroundPoint[];
  /** Facing after arrival. */
  yaw?: number;
  then?: MotionName;
  from?: number;
  carry?: boolean;
  /** Seconds to full speed; without it a short way is started faster than a long one. */
  ramp?: number;
  /** Minimum seconds to ease into a planted stop, when the run allows it. */
  brake?: number;
  /** Where the way came from and where it goes on to, so two moves in a row make one curve. */
  behind?: GroundPoint;
  onward?: GroundPoint;
  /** Seconds to turn into the way ahead; someone chasing a ball opens up in one step. */
  turnIn?: number;
  /** Take the facing on arrival at once, for a motion whose own first step does the turning. */
  square?: boolean;
  /** Eyes on this on the way. */
  watch?: GroundPoint;
  /** Force a gait instead of choosing one from the speed. */
  gait?: MotionName;
}

/** Metres between glove and hand at which a ball passes unseen. */
const TOGETHER = 0.1;
/** Metres two hands that hold on to each other move apart and together all the same. */
const DRIFT = 0.004;

/** Radians that somebody turns along these keys, to and fro. */
const turnedIn = (from: number, keys: { yaw: number }[]): number =>
  keys.reduce((sum, { yaw }, i) => sum + Math.abs(yaw - (keys[i - 1]?.yaw ?? from)), 0);

/** With time to spare, people first turn round, radians, and then set off. */
const TURN_FIRST = 1.7;
/** Radians a second at which they turn as they go when the way comes round to them. */
const TURNS_ON = 3;
/** Facing within this, radians, of where they go, they have come round. */
const CAME_ROUND = 0.3;
/** Metres a second and seconds: with faster or shorter than this left, there is no time for that. */
const HURRY = 5;
const LEISURE = 1.5;

/** Fastest that is still a walk, metres a second. */
const WALKING = 2.3;
const gaitFor = (speed: number): MotionName =>
  speed < WALKING ? "walk" : speed < 5 ? "jog" : "run";

/**
 * Whether a run lasting `seconds` can set off still facing `carried`. A turn past `TURN_FIRST`
 * has to happen on the spot first, and that needs a moment to spare. Without it the feet cross
 * the way the body is still facing, further than an ankle turns.
 */
export const runKeepsFacing = (
  carried: number,
  heading: number,
  seconds: number,
  topSpeed: number,
): boolean => {
  const round = Math.abs(turnBy(0, heading - carried, 1));
  if (round <= TURN_FIRST || topSpeed <= WALKING) return true;
  const left = seconds - turnSeconds(round);
  return left > LEISURE && (topSpeed * seconds) / left < HURRY;
};

/** Thrown in the pitcher's own way. */
const DELIVERIES = new Set<MotionName>([
  "pitch_sign_nod",
  "pitch_sign_shake",
  "pitch_set",
  "pitch_windup",
  "pitch_stretch",
]);

/** Metres that nobody sees a glove miss by. */
const CLOSE = 0.01;
/** The shortest time for a small step to the ball, in seconds, and metres a second in a longer one. */
const LEAST_STEP = 0.4;
const STEPS_AT = 1.8;

/** Mutable builder for one actor. Later calls interrupt earlier ones from their start time on. */
export class ActorDraft {
  readonly track: ActorTrack;
  /** Runner intervals whose path already includes the engine's sideways movement. */
  followed?: { from: number; until: number }[];
  /** Which way round their movements are played: a left-hander's are mirrored. */
  readonly side: "L" | "R";
  /**
   * The displacement-carrying motion most recently planned, and until when it plays. That is
   * before its end once something interrupts it, and an earlier interruption may still follow.
   */
  private carrying: { t0: number; end: number; turns: number; until: number } | null = null;

  private release: Release | null = null;
  /** The movement that a throw was worked out along, instead of the pitcher's own. */
  private along: ForcedThrow["motion"] | null = null;

  private isCarried(t: number): boolean {
    return this.carrying !== null && t > this.carrying.t0 && t < this.carrying.until;
  }

  constructor(options: ActorOptions, physique: Physique) {
    this.side = options.side;
    this.track = {
      role: options.role,
      team: options.team,
      playerId: options.playerId,
      physique,
      throws: options.throws ?? options.side,
      path: [{ t: 0, at: options.at, yaw: options.yaw }],
      segments: [],
      reaches: [],
      equipment: { ...options.equipment },
      visible: [0, FOREVER],
    };
    this.loop(options.idle, 0);
  }

  get scale(): number {
    return this.track.physique.height;
  }

  /** Travel tables are cached per track object, so sampling mid-build needs a new one. */
  private fresh(): ActorTrack {
    return { ...this.track };
  }

  where(t: number): Placement {
    const { at, yaw } = sampleRoot(this.fresh(), t);
    return { at, yaw };
  }

  /** Where a motion with its own displacement has taken the body by `t`, or null outside one. */
  private carriedTo(t: number): Placement | null {
    if (!this.carrying || !this.isCarried(t)) return null;
    const { t0, end, turns } = this.carrying;
    const { at, yaw } = this.where(t);
    const { pelvis } = bodyAt(this.fresh(), t);
    return {
      at: offsetBy(at, yaw, pelvis[0] * this.scale, pelvis[2] * this.scale),
      yaw: yaw + (turns * (t - t0)) / (end - t0),
    };
  }

  /** Where they set off from when interrupted at `t`, such as a pitcher in the follow-through. */
  setsOffFrom(t: number): Placement {
    return this.carriedTo(t) ?? this.where(t);
  }

  /** Metres a second. */
  speedAt(t: number): number {
    return sampleRoot(this.fresh(), t).speed;
  }

  /** When the journey planned so far ends. */
  get arrival(): number {
    return this.track.path[this.track.path.length - 1].t;
  }

  /** When the last movement planned so far gives way to waiting. */
  get idleFrom(): number {
    return this.track.segments[this.track.segments.length - 1].t0;
  }

  /** Root and pose at a moment, for lining props up with the body. */
  frame(t: number): ActorFrame {
    return sampleActor(this.fresh(), t);
  }

  /**
   * Drops everything planned from `t` on and pins the actor where they are. Interrupting a
   * motion that carries its own displacement moves the root under the body first.
   */
  private cut(t: number): Placement {
    const carried = this.carriedTo(t);
    if (carried && this.carrying) {
      const { until } = this.carrying;
      this.track.path = this.track.path.filter((k) => k.t < until);
      this.carrying = { ...this.carrying, until: t };
      // Two keys at one instant: the path jumps, the body does not.
      this.track.path = [
        ...this.track.path.filter((k) => k.t < t),
        { t, ...this.where(t) },
        { t, ...carried },
      ];
      this.loop("stand", t);
      return carried;
    }
    const here = this.where(t);
    const kept = this.track.path.filter((k) => k.t < t);
    // Keep a jump that happens exactly now, or the path would slide across it instead.
    const arriving = this.where(t - 1e-6);
    const jumped = distance(arriving.at, here.at) > 0.01;
    this.track.path = [...kept, ...(jumped ? [{ t, ...arriving }] : []), { t, ...here }];
    return here;
  }

  private params(motion: MotionName, target?: Vec3): MotionParams {
    const side = RIGHT_HANDED.has(motion) ? "R" : this.side;
    const person = personOf(this.track);
    const params: MotionParams = { side, style: styleOf(person) };
    if (DELIVERIES.has(motion)) {
      params.form = { ...formOf(person), slot: this.along?.form.slot ?? formOf(person).slot };
      params.style = this.along?.style ?? params.style;
    }
    return target ? { ...params, target } : params;
  }

  private push(motion: MotionName, t0: number, t1: number, offset: number, target?: Vec3): void {
    const kept = this.track.segments.filter((s) => s.t0 < t0);
    if (kept.length) kept[kept.length - 1] = { ...kept[kept.length - 1], t1: t0 };
    const params = motion.startsWith("rail_")
      ? { ...this.params(motion, target), height: this.scale }
      : this.params(motion, target);
    this.track.segments = [...kept, { t0, t1, motion, offset, params }];
  }

  /** Adds to what the motion planned last is played with. */
  private adjust(more: Partial<MotionParams>): void {
    const { segments } = this.track;
    const last = segments[segments.length - 1];
    last.params = { ...last.params, ...more };
  }

  /** Won't throw the ball fielded last before `t`, so doesn't set up for it on the way up. */
  keepsBall(t: number): void {
    const last = this.track.segments
      .filter((s) => /^field_(?:ground|backhand)$/.test(s.motion) && s.t0 < t)
      .pop();
    if (last && last.t1 > t - 1) last.params = { ...last.params, keeps: true };
  }

  loop(motion: MotionName, t: number, watch?: GroundPoint): void {
    this.push(motion, t, FOREVER, styleOf(personOf(this.track)) * 2);
    if (watch) this.track.segments[this.track.segments.length - 1].watch = watch;
  }

  /** A motion with its own displacement hands the path over to where the body ended up. */
  private finish(
    motion: MotionName,
    { t0, end }: { t0: number; end: number },
    then: MotionName,
  ): void {
    const [{ params }] = this.track.segments.slice(-1);
    if (!isLocomotion(motion)) {
      const here = this.cut(end);
      const exit = getMotionExit(motion, params);
      this.track.path.push({
        t: end,
        at: offsetBy(here.at, here.yaw, exit.x * this.scale, exit.z * this.scale),
        yaw: here.yaw + exit.yaw,
      });
      const travels = Math.hypot(exit.x, exit.z) > 0.25 || Math.abs(exit.yaw) > 0.2;
      this.carrying = travels ? { t0, end, turns: exit.yaw, until: end } : null;
    }
    this.loop(then, end);
  }

  private interrupt(t: number): void {
    if (this.isCarried(t)) this.cut(t);
  }

  /** Plans something only to look at how it goes, and takes all of it back. */
  rehearse<T>(look: () => T): T {
    const { track, carrying } = this;
    const before = { ...track, path: [...track.path], segments: [...track.segments] };
    const seen = look();
    Object.assign(track, before);
    this.carrying = carrying;
    return seen;
  }

  /** Shapes the swing in progress at `t` once it is known where the ball goes. */
  aimSwing(t: number, aimed: Pick<MotionParams, "aim" | "impact" | "shape">): void {
    this.track.segments = this.track.segments.map((s) =>
      s.motion === "bat_swing" && s.t0 <= t && t < s.t1
        ? { ...s, params: { ...s.params, ...aimed } }
        : s,
    );
  }

  /** Plays a motion so that its marker falls exactly at `at`. Returns when it ends. */
  sync({
    motion,
    marker,
    at,
    then = "stand",
    target,
    running,
    clear,
    turn,
    height,
    strides,
    late = 0,
    recoverBy,
  }: MarkedMotion): number {
    const info = getMotionInfo(motion, this.params(motion));
    const lead = info.markers[marker] ?? info.duration / 2;
    const t0 = this.offKnees(motion, Math.max(0, at - lead + late));
    const recovery = recoverBy !== undefined && recoverBy > at ? recoverBy : undefined;
    const end = recovery ?? at - lead + info.duration;
    this.interrupt(t0);
    this.push(motion, t0, end, t0 - (at - lead), target);
    if (recovery !== undefined) {
      this.track.segments.at(-1)!.recovery = {
        after: lead,
        rate: (info.duration - lead) / (recovery - at),
      };
    }
    if (running || clear || turn || height || strides)
      this.adjust({ running, clear, turn, height, strides });
    this.finish(motion, { t0, end }, then);
    return end;
  }

  /** A catcher on his knees after a block closes the mitt on the ball before he comes up to throw. */
  private offKnees(motion: MotionName, t0: number): number {
    const { segments, reaches } = this.track;
    const down = segments.some((s) => s.motion === "catcher_block" && s.t0 < t0 && t0 < s.t1);
    if (motion !== "catcher_throw" || !down) return t0;
    const picksUp = reaches.findLast(({ hand, target }) => hand === "glove" && target);
    return Math.max(t0, (picksUp?.t ?? 0) + MITT_CLOSES);
  }

  lasts(motion: MotionName): number {
    return getMotionInfo(motion, this.params(motion)).duration;
  }

  /** Seconds from the start of a motion to one of its markers. */
  markerOf(motion: MotionName, marker: MotionMarker): number {
    return getMotionInfo(motion, this.params(motion)).markers[marker] ?? 0;
  }

  /** Small things people do while they wait, from `from` until `until`, then the resting pose. */
  idle(kind: IdleKind, seed: string, { from, until }: { from: number; until: number }): void {
    const [first] = this.track.segments.filter((s) => s.t0 <= from).slice(-1);
    const entries = planIdle(
      kind,
      `${this.track.playerId ?? this.track.role}:${seed}`,
      from,
      until,
    );
    for (const { motion, t0, t1, offset, style } of entries) {
      this.push(motion, t0, t1, offset);
      this.adjust({ style });
    }
    this.loop(first?.motion ?? "stand", until);
  }

  /** Plays every recording left for right. */
  get mirrored(): boolean {
    return this.side === "L";
  }

  /** Plays a recording on the spot, chosen by `style`, cut short at `until`. */
  act(
    motion: MotionName,
    t: number,
    { style, until, then }: { style: number; until: number; then: MotionName },
  ): void {
    const { duration } = getMotionInfo(motion, { style });
    const from = Math.max(0, t);
    this.push(motion, from, Math.min(until, t + duration), from - t);
    const { segments } = this.track;
    const last = segments[segments.length - 1];
    last.params = { ...last.params, style };
    if (last.t1 < FOREVER) this.loop(then, last.t1);
  }

  /** Plays a motion once, or its first `longest` seconds. Returns when it ends. */
  play(
    motion: MotionName,
    t: number,
    then: MotionName = "stand",
    { longest = Infinity, ...more }: { longest?: number } & Partial<MotionParams> = {},
  ): number {
    const { duration } = getMotionInfo(motion, { ...this.params(motion), ...more });
    const end = t + Math.min(longest, duration);
    this.interrupt(t);
    this.push(motion, t, end, 0);
    this.adjust(more);
    this.finish(motion, { t0: t, end }, then);
    return end;
  }

  /**
   * On their feet by `t`, if they would be crouching behind the plate then: as late as they can
   * without hurrying, and never before the crouch planned last begins.
   */
  upBy(t: number): void {
    const last = this.track.segments[this.track.segments.length - 1];
    if (last.motion !== "catcher_crouch" || last.t0 >= t) return;
    this.play("catcher_rise_ball", Math.max(last.t0, t - this.lasts("catcher_rise_ball")), "stand");
  }

  /** Since when they have been crouching behind the plate, or null when they aren't. */
  get crouchedSince(): number | null {
    const { motion, t0 } = this.track.segments[this.track.segments.length - 1];
    return motion === "catcher_crouch" ? t0 : null;
  }

  /** The soonest this motion's marker can come if they have to get up from a crouch first. */
  soonestStanding(motion: MotionName, marker: MotionMarker): number {
    const { motion: doing, t0 } = this.track.segments[this.track.segments.length - 1];
    if (doing !== "catcher_crouch") return 0;
    const { markers } = getMotionInfo(motion, this.params(motion));
    return t0 + this.lasts("catcher_rise_ball") + (markers[marker] ?? 0);
  }

  /** Where to stand, facing `yaw`, so that this motion's marker lands on a world point. */
  spotFor(
    motion: MotionName,
    marker: MotionMarker,
    point: Vec3,
    yaw: number,
    target?: Vec3,
    height?: number,
  ): GroundPoint {
    const p = getMotionPoint(motion, marker, { ...this.params(motion, target), height }) ?? ORIGIN;
    return offsetBy([point[0], point[2]], yaw, -p[0] * this.scale, -p[2] * this.scale);
  }

  /** World position of a motion's marker when played from `placement`. */
  markerPoint(
    motion: MotionName,
    marker: MotionMarker,
    { at, yaw }: Placement,
    target?: Vec3,
  ): Vec3 {
    const p = getMotionPoint(motion, marker, this.params(motion, target)) ?? ORIGIN;
    const [x, z] = offsetBy(at, yaw, p[0] * this.scale, p[2] * this.scale);
    return [x, groundHeight(...at) + p[1] * this.scale, z];
  }

  /** Whoever is on the move slows down to a stand by `t` instead of stopping dead. */
  halt(t: number): void {
    // A kneeling throw interrupts a skid. Let face() carry the hips into
    // the pivot instead of applying a second running stop to the slide.
    if (this.isCarried(t) && this.track.kneeThrows?.some((at) => at >= t && at - t <= 0.61)) return;
    // Someone at full speed takes longer over it.
    const seconds = Math.max(0.6, sampleRoot(this.fresh(), t - 0.8).speed / 6);
    // One run may be made of several movements: a catch on the way, then the last strides.
    const doing = this.track.segments
      .filter((s) => s.t0 < t)
      .reduce<ActorSegment | null>(
        (run, s) => (run && isLocomotion(run.motion) && isLocomotion(s.motion) ? run : s),
        null,
      );
    // Not before the ball is in the glove, or it would arrive ahead of whoever catches it.
    const caught = Math.max(0, ...this.track.reaches.filter((r) => r.t < t).map((r) => r.t));
    const from = Math.max(t - seconds, doing?.t0 ?? 0, caught);
    const before = this.fresh();
    if (t - from < 0.1 || sampleRoot(before, t - 1e-3).speed < 0.5) return;
    this.cut(t);
    // Ground covered at first as fast as before, then ever slower.
    const steps = Math.ceil((t - from) / 0.05);
    const slower = Array.from({ length: steps }, (_, i) => {
      const share = (i + 1) / steps;
      const { at, yaw } = sampleRoot(before, from + (t - from) * (share - share ** 2 / 2));
      return { t: from + (t - from) * share, at, yaw };
    });
    const start = { t: from, ...this.where(from) };
    this.track.path = [...this.track.path.filter((k) => k.t < from), start, ...slower];
    this.loop("stand", t);
  }

  /** Runs on the way they face from `t`, ever slower, and comes to a stand after `seconds`. */
  coast(t: number, seconds: number): void {
    const { speed } = sampleRoot(this.fresh(), t - 1e-3);
    const { at, yaw } = this.cut(t);
    const steps = Math.ceil(seconds / 0.05);
    for (let i = 1; i <= steps; i++) {
      const s = (seconds * i) / steps;
      const metres = speed * (s - (s * s) / (2 * seconds));
      this.track.path.push({ t: t + s, at: offsetBy(at, yaw, 0, metres), yaw });
    }
  }

  /**
   * Brings the feet closer by what the arm falls short of the ball that it takes at `t`, `most`
   * metres at most and not before `since`. Whatever comes after starts from there. A ball that
   * comes down gets to a shorter arm by itself: `falls` is how far, in metres.
   */
  closesIn(
    t: number,
    since: number,
    { most, falls, high }: { most: number; falls: number; high: boolean },
  ): void {
    let left = most;
    const missing = (): Vec3 => {
      const track = this.fresh();
      const up = Math.min(falls, outOfReach(track, t)[1]);
      if (up <= 0) return outOfReach(track, t);
      const reaches = track.reaches.map((reach) =>
        reach.hand === "glove" && reach.t === t && reach.target
          ? { ...reach, target: add(reach.target, [0, -up, 0]) }
          : reach,
      );
      return outOfReach({ ...track, reaches }, t);
    };
    // From the new spot the arm is in another place, so a second look gets it right.
    for (let looks = 0; looks < 2; looks++) {
      const [x, , z] = missing();
      const off = Math.hypot(x, z);
      if (off < CLOSE || left < CLOSE) return;
      const share = Math.min(1, left / off);
      left -= off * share;
      const by = offsetBy([0, 0], this.where(t).yaw, x * share, z * share);
      // Get under a high ball before raising the glove. A short adjustment
      // can finish early. Keep enough time for the peak of the smooth step.
      const end = high ? Math.min(t, Math.max(since + (1.5 * off) / STEPS_AT, t - LEAST_STEP)) : t;
      const t0 = Math.max(since, end - Math.max(LEAST_STEP, off / STEPS_AT));
      if (t0 >= end) return;
      const { path } = this.track;
      const pieces = Math.ceil((end - t0) / 0.05);
      const between = Array.from({ length: pieces + 1 }, (_, i) => t0 + ((end - t0) * i) / pieces)
        .filter((when) => path.every((key) => Math.abs(key.t - when) > 0.005))
        .map((when) => ({ t: when, ...this.where(when) }));
      this.track.path = [...path, ...between]
        .sort((one, other) => one.t - other.t)
        .map((key) => {
          const s = Math.min(1, Math.max(0, (key.t - t0) / (end - t0)));
          const far = s * s * (3 - 2 * s);
          return { ...key, at: [key.at[0] + by[0] * far, key.at[1] + by[1] * far] };
        });
    }
  }

  /** Turns on the spot, in the time the steps take unless there is less. Returns when it ends. */
  face(t: number, toward: GroundPoint | number, seconds = Infinity): number {
    const here = this.cut(t);
    const yaw = typeof toward === "number" ? toward : yawToward(here.at, toward);
    const needed = turnSeconds(turnBy(0, yaw - here.yaw, 1));
    const end = t + Math.min(seconds, needed);
    this.track.path.push({ t: end, at: here.at, yaw });
    return end;
  }

  /** Travels a route and arrives at `t1`. */
  go({
    t0,
    t1,
    via,
    yaw,
    then = "stand",
    from,
    carry,
    ramp,
    brake,
    behind,
    onward,
    gait,
    turnIn,
    square,
    watch,
  }: Move): void {
    const here = this.cut(t0);
    const moved = travel([here.at, ...via], { t0, t1, from, carry, ramp, brake, behind, onward });
    if (!moved) {
      if (yaw !== undefined) this.face(t0, yaw);
      this.loop(then, t0);
      return;
    }
    const { keys, topSpeed } = moved;
    const heading = moved.keys[0].yaw ?? here.yaw;
    const round = Math.abs(turnBy(0, heading - here.yaw, 1));
    const left = t1 - t0 - turnSeconds(round);
    const unhurried = left > LEISURE && (topSpeed * (t1 - t0)) / left < HURRY;
    if (round > TURN_FIRST && topSpeed > WALKING && unhurried && !from) {
      const set = this.face(t0, heading);
      // A bucket stays in the hand meanwhile.
      this.loop(gait?.startsWith("bucket_") ? "bucket_hold" : "stand", t0);
      this.go({ t0: set, t1, via, yaw, then, carry, ramp, brake, behind, onward, gait });
      return;
    }
    // Turn into the run over the first steps instead of snapping.
    const turning = turnIn ?? 0.45 + 0.3 * Math.max(0, round / (Math.PI / 2) - 1);
    // Followed all the way round: past half a circle the shortest way would change sides.
    let toward = here.yaw;
    let turned = keys.map((k) => {
      toward = turnBy(toward, k.yaw ?? toward, 1);
      const share = Math.min(1, (k.t - t0) / turning);
      return { ...k, yaw: here.yaw + (toward - here.yaw) * share };
    });
    // Whoever sets off nearly backward turns to the side that the way then bends to, if it comes
    // round to them soon.
    const first = turnBy(here.yaw, heading, 1);
    let ahead = first - Math.sign(first - here.yaw) * 2 * Math.PI;
    let [last, since] = [here.yaw, t0];
    let meets = false;
    const other = keys.map((k) => {
      ahead = turnBy(ahead, k.yaw ?? ahead, 1);
      const most = TURNS_ON * (k.t - since);
      last += Math.min(most, Math.max(-most, ahead - last));
      since = k.t;
      meets ||= Math.abs(ahead - last) < CAME_ROUND && k.t - t0 <= turning;
      return { ...k, yaw: last };
    });
    if (meets && turnedIn(here.yaw, other) < turnedIn(here.yaw, turned)) turned = other;
    this.track.path.push(...turned);
    this.push(gait ?? gaitFor(topSpeed), t0, t1, 0);
    if (watch) this.track.segments[this.track.segments.length - 1].watch = watch;
    this.loop(then, t1);
    if (yaw !== undefined) {
      const last = turned[turned.length - 1];
      const seconds = square ? 0 : turnSeconds(turnBy(0, yaw - (last.yaw ?? yaw), 1));
      this.track.path.push({ t: t1 + seconds, at: last.at, yaw });
    }
  }

  /**
   * Low side steps to a spot, facing `yaw` there, ending in the ready stance. `upright` takes him
   * there on his feet, walking backward, and leaves him standing.
   */
  shuffle({
    t0,
    t1,
    to,
    yaw,
    upright = false,
  }: {
    t0: number;
    t1: number;
    to: GroundPoint;
    yaw: number;
    upright?: boolean;
  }): void {
    const here = this.cut(t0);
    const [dx, dz] = [to[0] - here.at[0], to[1] - here.at[1]];
    const [c, s] = [Math.cos(here.yaw), Math.sin(here.yaw)];
    const slide = {
      x: (dx * c - dz * s) / this.scale,
      z: (dx * s + dz * c) / this.scale,
      yaw: turnBy(0, yaw - here.yaw, 1),
      seconds: t1 - t0,
      ...(upright && { upright }),
    };
    const params = { ...this.params("field_shuffle"), slide };
    const end = t0 + getMotionInfo("field_shuffle", params).duration;
    this.push("field_shuffle", t0, end, 0);
    this.adjust({ slide });
    const exit = getMotionExit("field_shuffle", params);
    this.cut(end);
    // The motion comes in whole steps of a few centimetres; what is missing is made up on the way.
    const { path } = this.track;
    const last = path[path.length - 1];
    const missing = slide.yaw - exit.yaw;
    last.yaw = here.yaw + missing;
    last.at = offsetBy(to, last.yaw, -exit.x * this.scale, -exit.z * this.scale);
    path.push({ t: end, at: to, yaw: last.yaw + exit.yaw });
    this.carrying = { t0, end, turns: exit.yaw, until: end };
    this.loop(upright ? "stand" : "field_ready", end);
  }

  /** Blends the last strides of a run into the facing wanted on arrival. */
  settleFacing(t: number, yaw: number, seconds = 0.45): void {
    // The first key at a slide's exit belongs to the old stance. Rotating
    // it swings the outgoing hips around the takeoff spot several metres away.
    const skid = this.track.segments.findLast(
      (s) => s.t0 < t && (s.motion === "field_slide" || s.motion === "field_dive"),
    );
    const from = Math.max(t - seconds, skid?.t1 ?? -Infinity);
    // What is left at the end is spread over the strides before, so that a bend never turns it round.
    const left = turnBy(0, yaw - this.where(t).yaw, 1);
    this.track.path = this.track.path.map((k, i, path) =>
      k.t >= from &&
      k.t <= t &&
      k.yaw !== undefined &&
      (!skid || k.t !== skid.t1 || path[i + 1]?.t !== k.t)
        ? { ...k, yaw: k.yaw + left * (1 - (t - k.t) / Math.max(0.001, t - from)) }
        : k,
    );
  }

  reach(
    hand: HandKind,
    t: number,
    target: Vec3 | null,
    ease = 0.3,
    like?: ReachConstraint["like"],
  ): void {
    this.track.reaches.push({ t, hand, target, ease, ...(like && { like }) });
  }

  /**
   * Throws along this movement from now on, because the throw to come was worked out in it: its arm
   * slot, and its recorded delivery (`style`), or the hips would pull the planted front foot along. His
   * kick, his turn and his follow-through stay his own.
   */
  throwsAlong(motion: ForcedThrow["motion"]): void {
    this.along = motion;
  }

  /** Muscles and fingers do the throw that lets the ball go at `t`; nothing has to lead the hand. */
  throwsByForce(
    thrown: ForcedThrow,
    t: number,
    by: Omit<NonNullable<ActorTrack["forced"]>, "t" | "thrown"> = {},
  ): void {
    this.track.forced = { t, thrown, ...by };
  }

  /** Lets a pitch go, with the hand as fast as the ball and turned for its spin (`finished`). */
  letsGo(release: Release): void {
    this.release = release;
    this.reach("throwing", release.t, release.at, 0.18);
  }

  /**
   * `track` with the throw worked out. Only now, because what he does next, such as going after a ball
   * that comes back at him, already changes how he stands as he lets go.
   */
  finished(track: ActorTrack): ActorTrack {
    const { release } = this;
    if (!release) return track;
    const lets = track.reaches.findIndex((r) => r.t === release.t && r.hand === "throwing");
    const others = track.reaches.filter((_, i) => i !== lets);
    return {
      ...track,
      reaches: track.reaches.with(lets, releaseOf({ ...track, reaches: others }, release)),
    };
  }

  hand(hand: HandKind, t: number): Vec3 {
    return handPoint(this.fresh(), t, hand);
  }

  /** When glove and hand are last together before the throwing arm opens. */
  handsMeet(from: number, until: number): number {
    const track = this.fresh();
    let [closest, nearest] = [Infinity, from];
    let later = { t: until, metres: Infinity };
    // Backward, because the hands part only just before the end.
    for (let t = until; t >= from; ) {
      const { pose } = sampleActor(track, t);
      const [a, b] = (["glove", "throwing"] as const).map((hand) =>
        ballPoint(pose, hand, track.throws),
      );
      const metres = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      // Held together they still drift by a hair: they part where they stop being hardly closer.
      if (later.metres < TOGETHER && metres > later.metres - DRIFT) return later.t;
      if (metres < closest) [closest, nearest] = [metres, t];
      later = { t, metres };
      // Hands far apart are not together a sixtieth of a second later either.
      t -= metres > 0.6 ? 1 / 30 : 1 / 60;
    }
    return nearest;
  }

  hide(t: number): void {
    this.track.visible = [this.track.visible[0], t];
  }
}
