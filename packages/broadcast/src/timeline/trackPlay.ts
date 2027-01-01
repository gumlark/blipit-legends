import type { BagCall, BallPath, GloveMoment, Track } from "@blipit/engine";
import type { DefensivePosition, GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import {
  bagInset,
  BALL_RADIUS,
  DEFENSIVE_POSITIONS,
  distance,
  FIRST,
  GRAVITY,
  HOME,
  yawToward,
} from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { getMotionInfo, sampleMotion, slideSeconds } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { BULLPEN, distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { handsNear } from "@blipit/scene3d/renderer/ballpark/stands";
import { flight, flightPosition, flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import { isLocomotion, turnBy } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, BallSegment } from "@blipit/scene3d/timeline/types";
import type { PitchEvent, RecordedPitch, RecordedStep } from "@feat/gameplay/context/playEvents";

import type { ActorDraft } from "./actorDraft";
import { behindCenter } from "./behindCenter";
import { callCatch, callFair } from "./calls";
import { collide, runnersStepAround } from "./collide";
import { LONGER } from "./comesDown";
import type { Bag } from "./fielding";
import { bagSpot, inFrontOf, offBag, pursue } from "./fielding";
import {
  brakeAtFence,
  comesRound,
  follow,
  insideTheFence,
  leaveItTo,
  noStepBack,
  setOffFrom,
  slideApproach,
  spotOn,
  type Stop,
  wayOf,
} from "./followTrack";
import { GREATNESS, greatPlayOf, isChased } from "./greatPlay";
import { REACT } from "./handling";
import { hearStrikes } from "./hearStrikes";
import type { LiveBall, Shown } from "./inPlay";
import {
  CALLS_APART,
  callsCatch,
  edgeOf,
  LOFT,
  MOVES_IN,
  pivotSpot,
  QUICK_TROT,
  roleOf,
  roundTheBases,
  slideFor,
} from "./inPlay";
import { bendInto } from "./intoTheSeats";
import { jumpOut } from "./jumpOut";
import { keepApart } from "./keepApart";
import { backOnField, onFoulPole } from "./offThePole";
import { cueOuts } from "./outCalls";
import { outOfTheWay } from "./outOfTheWay";
import { LIES, LOW, takesWith } from "./pickupMotion";
import type { Delivery } from "./pitchSequence";
import type { BallKey } from "./recordedBall";
import {
  battedKeys,
  dropsFrom,
  legsThrough,
  onField,
  partOf,
  pocketAt,
  recordedThrow,
  TICKS,
  trackedKeys,
  untilPicked,
} from "./recordedBall";
import { roomAtBag } from "./roomAtBag";
import { offsetBy } from "./route";
import { type ScriptDraft, THROW_SET } from "./scriptDraft";
import { holdsRunner } from "./stage";
import { directionOf } from "./toward";
import { type BallAtBag, type OutOnBases, runAsRecorded } from "./trackRunners";

/** Metres from the bag within which a runner makes it a close one, and seconds until its call. */
const CLOSE_CALL = 6;
const UNTIL_CALLED = 0.7;
/** Metres from the bag within which whoever made a tag stands where the runner comes to rest. */
const ON_TOP = 0.8;

/** A ball in play that the engine recorded from start to end. */
export interface RecordedPlay extends RecordedPitch {
  path: BallPath;
  track: Track;
}

export const recordedPlayOf = ({ recorded, outcome }: PitchEvent): RecordedPlay | null =>
  outcome === "in_play" && recorded?.path && recorded.track && recorded.steps.length
    ? (recorded as RecordedPlay)
    : null;

/** A live ball as the engine recorded it: hit, or one that nobody hit and that has no `path`. */
export type LiveRecord = Pick<RecordedPitch, "steps"> & {
  launch?: RecordedPitch["launch"];
  path: BallPath | null;
  track: Track;
};

type StepOf<T extends RecordedStep["type"]> = Extract<RecordedStep, { type: T }>;

const BAGS = [0, 1, 2, 3] as const;
/** Metres from a bag at which a fielder with a throw coming counts as covering it. */
const COVERS = 2;
/** Metres under which a ball is tossed. */
const TOSS = 7;
/** Seconds between a catch at a bag and the next throw that make it one movement. */
const TURNS = 1.1;
/** Seconds from the bat to the glove in which a pitcher is still falling off the mound. */
const SUDDEN = 0.55;
/** Catches out of which an outfielder steps into the throw. */
const GATHERS_FROM = new Set<MotionName>(["field_ground", "field_catch_high", "field_catch_chest"]);
/** Seconds after a catch and after a throw at which someone is free to go somewhere else. */
const FREE = { catch: 0.55, throw: 0.6, deflection: 0.18 };
/** Metres, and metres a second, that somebody goes on after a pickup, before he sets for the throw. */
const GATHER_STEP = 1.2;
const GATHER_PACE = 2.6;
/** Seconds from a catch until they set off to a bag with the ball themselves. */
const GATHERS = 0.38;
/** Metres a second at which they get there when they need the time to come round first. */
const HURRIES = 5;
/** And when they are late for the out, a sprint. */
const SPRINTS = 7;
/** Seconds in which the hips come round with the first strides; slower, and the legs cross more. */
const COMES_ROUND = 0.3;
/** Seconds until both feet are down after a run to the bag; stepping off sooner crosses the legs. */
const BOTH_FEET = 0.35;
/** Farther round than this, radians, and the first stride would cross the legs. */
const OPENS_UP = 0.6;
/** Metres a second over a run after a ball: the engine's fastest get this far. */
const FULL_TILT = 8.4;
/** Metres short of the ball that a dive or a leap comes up. */
const SHORT = 0.45;

/** Metres that hands get to without a step, and seconds after the engine's catch to wait for it. */
const HANDS_REACH = 0.7;
const LETS_IT_COME = 0.14;
/** Metres a second over a run to a bag, above which the throw is caught without stopping there. */
const RUNS_ONTO = 5;
/** Seconds in which someone who caught a throw on the run comes to a stop. */
const SLOWS_DOWN = 0.7;
/** A later putout needs a separate carry after the catch (see retire). */
const ONE_STRIDE = 0.3;

/** Seconds after a ball strikes a foul pole until the crowd reacts. */
const CLANGS = 0.5;
const HANDLED = new Set<RecordedStep["type"]>(["fielded", "misplayed", "ballOver"]);

const nearestBag = (at: GroundPoint): Bag | null =>
  BAGS.find((bag) => distance(bagSpot(bag), at) < COVERS) ?? null;

/** Seconds of the run to first in which he opens up to the throw, and radians left for the bag. */
const LAST_STRIDES = 0.5;
const LAST_STEP = 0.9;
const QUICK_STEP = 0.25;
/** From closer than this, metres, he steps over to the bag sideways, once he has seen it is his. */
const STEPS_OVER = 2.4;
const SEES_IT = 0.25;

/** Plant the back cleat against the infield side of first. FIRST marks the outside
 * corner, so the centre of the 18-inch bag is half a diagonal to its left. */
const stretchAtFirst = (
  catcher: ActorDraft,
  { yaw, lead }: { yaw: number; lead: number },
): GroundPoint => {
  const half = 0.2286;
  const { side, scale } = catcher;
  const pose = sampleMotion("field_stretch_first", lead, { side });
  const [x, , z] = solePoint(pose, side === "L" ? "l" : "r");
  // solePoint is under the ball of the foot. Leave room for the side of the shoe.
  const back = (half + 0.04 * scale) / Math.SQRT2;
  const foot: GroundPoint = [FIRST[0] - half * Math.SQRT2 - back, FIRST[1] - back];
  return offsetBy(foot, yaw, -x * scale, -z * scale);
};

/** Plant for the sweep, keeping the receiver on the open side of the bag.
 * Turn at most 60 degrees from the throw so the ball stays in front. */
const stanceForTag = (
  actor: ActorDraft,
  { point, cover, from }: { point: Vec3; cover: GroundPoint; from: GroundPoint },
) => {
  const incoming = yawToward(cover, from);
  const straight = actor.spotFor("field_tag", "touch", point, incoming);
  const target: GroundPoint = [point[0], point[2]];
  const open = turnBy(0, yawToward(cover, target) - yawToward(straight, target), 1);
  const yaw = incoming + Math.sign(open) * Math.min(Math.abs(open), Math.PI / 3);
  return { yaw, at: actor.spotFor("field_tag", "touch", point, yaw) };
};

/** Seconds before a pickup over which it shows where the ball comes from. */
const READS = 0.2;
/** Radians away from home from which a fielder has to turn to the ball. */
const FROM_BEHIND = 1;
/** Metres beyond the pickup that he looks. */
const LOOKS_TO = 6;

/** Metres a second at which a glove comes down for a tag at most. */
const SWINGS = 7;

/** Seconds that the glove takes to close before the feet turn him round. */
const CLOSES = 0.04;
/** Seconds into a block until he is on his way up. A ball he gets before that lies at his knees. */
const KNEELS = 1.05;
/** Seconds before a throw in which a catcher who is still down has to pop up. */
const POP_UP = 0.75;

/** Everyone in the field, and the ball, as the engine moved them. */
export class Defense {
  private readonly ways = new Map<DefensivePosition, Stop[]>();
  private readonly free = new Map<DefensivePosition, number>();
  private readonly roles = new Map<string, DefensivePosition>();
  private readonly batted: BallKey[];
  private readonly tracked: BallKey[];
  private holder: { role: DefensivePosition; since: number; stand?: number } | null = null;
  /** When the ball last left a bat, a hand or a glove. */
  private loose: number;
  private loosePath?: BallPath;
  private touched = false;
  first: {
    role: DefensivePosition;
    t: number;
    at: Vec3;
    caught: boolean;
    control: number;
    /** How it was taken; null when it came out again. */
    motion: MotionName | null;
  } | null = null;
  readonly atBags: BallAtBag[] = [];
  readonly outs: OutOnBases[] = [];

  constructor(
    private readonly live: LiveBall,
    private readonly play: LiveRecord,
    /**
     * Where the ball was as it became live, whether the catcher had it, and until when he is down on
     * his knees for it.
     */
    { from, held = false, down }: { from: Vec3; held?: boolean; down?: number | null },
  ) {
    const { draft, contactAt } = live;
    for (const role of DEFENSIVE_POSITIONS) {
      const actor = draft.get(role);
      const { playerId } = actor.track;
      const way = insideTheFence(wayOf(play.track, playerId, contactAt));
      // Whoever holds a runner stands clear of them, a step or two from where the engine has him.
      this.ways.set(role, role === "1B" ? setOffFrom(way, actor.where(contactAt).at) : way);
      this.free.set(role, contactAt + REACT);
      if (playerId) this.roles.set(playerId, role);
    }
    if (down) this.free.set("C", down);
    this.tracked = trackedKeys(play.track, contactAt);
    this.batted = play.path
      ? battedKeys(play.path, { t0: contactAt, from, launch: play.launch })
      : dropsFrom(this.tracked, from);
    this.loose = contactAt;
    if (!held) return;
    this.touched = true;
    this.holder = { role: "C", since: contactAt };
  }

  private clock(tick: number): number {
    return this.live.contactAt + tick / TICKS;
  }

  private wayFor(role: DefensivePosition): Stop[] {
    return this.ways.get(role)!;
  }

  /** The way on from his own part. A first baseman who held a runner is already part of it. */
  private wayBack(role: DefensivePosition): Stop[] {
    const way = this.wayFor(role);
    if (role !== "1B" || !holdsRunner(this.live.event.before)) return way;
    const from = this.free.get(role)!;
    return noStepBack(way, from, this.live.draft.get(role).setsOffFrom(from).at);
  }

  /** Every spot the ball was seen at since it was last touched, and before. */
  private whole(): BallKey[] {
    return this.touched ? this.tracked : this.batted;
  }

  /** The ball on its own from when it was last touched until `t`, when it may be picked up. */
  private flies(t: number, picked = true, strikes?: ActorRole): Vec3 {
    if (this.loosePath && t > this.loose) {
      // The hand can let go a moment later than the engine's. The ball makes up for it on the way.
      const flown = t - this.clock(this.loosePath.startTick);
      const legs = recordedThrow(this.loosePath, flown, this.loose, t, this.lastSeen);
      const bounced = this.loosePath.strikes?.[0]?.kind === "runner";
      this.loosePath = undefined;
      const thrower = this.live.draft.ball.findLast((seg) => seg.kind === "held");
      this.live.draft.fly(...legs);
      if (thrower?.kind === "held" && !bounced)
        this.live.draft.threw({ from: thrower.by, to: strikes, t0: this.loose, t1: t });
      return legs[legs.length - 1].to;
    }
    const rolls = this.touched || !this.play.path;
    const keys = partOf(
      rolls && picked ? untilPicked(this.whole(), { since: this.loose, t }) : this.whole(),
      this.loose,
      t,
    );
    // From where it was last seen, and not from where the engine has the middle of the player.
    if (this.touched) keys[0].at = this.lastSeen;
    this.live.draft.fly(...legsThrough(keys));
    return keys[keys.length - 1].at;
  }

  /** The play was over before anybody had it. */
  private fliesOut(): void {
    const last = this.tracked[this.tracked.length - 1].t;
    this.flies(Math.max(last, this.loose) + 0.02, false);
  }

  private lastSeen: Vec3 = [0, 1, 0];
  /** Who took a ball with the back to the infield, and when. */
  private faces: { role: DefensivePosition; since: number } | null = null;

  /**
   * On a bullet the engine's fielder gets to a spot that our body has no time to reach. The ball
   * comes on to them, a few hundredths of a second later.
   */
  private meets(role: DefensivePosition, tick: number): number {
    const t = this.clock(tick);
    if (this.touched) return t;
    const from = this.free.get(role)!;
    const here = this.live.draft.get(role).setsOffFrom(from).at;
    const lead = getMotionInfo("field_ground").markers.catch ?? 0.5;
    const steps = Math.max(0, t - lead - from - 0.2) * FULL_TILT;
    const off = (when: number): number => {
      const [, { at }] = partOf(this.batted, when, when);
      return Math.max(HANDS_REACH + steps, distance([at[0], at[2]], here));
    };
    let best = t;
    for (let when = t; when <= t + LETS_IT_COME; when += 0.01)
      if (off(when) < off(best) - 0.01) best = when;
    return best;
  }

  /** Somebody gets to a ball that nobody threw. */
  private take(role: DefensivePosition, step: StepOf<"fielded" | "misplayed">): void {
    const { draft } = this.live;
    const actor = draft.get(role);
    // A short hop can roll on to the fielder. An airborne catch must
    // meet the recorded flight before its first bounce or wall contact.
    const t =
      step.touchTick !== undefined ||
      (step.type === "fielded" && (step.inAir || this.play.path?.spins))
        ? this.clock(step.touchTick ?? step.tick)
        : this.meets(role, step.tick);
    const recovering = !!this.loosePath;
    const inside = step.type === "misplayed" ? step.glove : undefined;
    const at = this.flies(t);
    if (step.type === "fielded" && role === "C" && this.kneels(t)) {
      // Nothing to go after: he puts the mitt on it where he is.
      actor.reach("glove", t, at, 0.35);
      draft.hold(t, role, "glove");
      draft.sound(t, "glove_catch", at, 0.4);
      this.first ??= { role, t, control: t, at, caught: false, motion: null };
      this.touched = true;
      this.lastSeen = at;
      this.free.set(role, Math.max(t, this.free.get(role)!) + FREE.catch);
      this.holder = { role, since: t };
      return;
    }
    const way = this.wayFor(role);
    const stands = spotOn(way, t);
    const inAir = step.type === "fielded" ? step.inAir : !this.touched && this.inAirAt(t);
    const back = recovering || inAir ? null : this.comesBack(role, t, at);
    // Turn to the loose ball. Facing home while trying to gather it can
    // put the player on the far side, a full stride short of the glove.
    const yaw = yawToward(stands, recovering ? [at[0], at[2]] : (back ?? HOME));
    const [dx, dz] = [at[0] - stands[0], at[2] - stands[1]];
    // Their left as they face the plate, where a right-hander wears the glove.
    const left = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const gloveSide = actor.track.throws === "R" ? left > -0.4 : left < 0.4;
    const comes = draft.ball[draft.ball.length - 1];
    const velocity = comes?.kind === "flight" ? flightVelocity(comes, comes.t1) : undefined;
    const falls = velocity ? -velocity[1] : 0;
    const sudden = role === "P" && !recovering && t - this.clock(0) < SUDDEN;
    // A tipped fly can enter the glove below the end of the incoming flight.
    // Choose the pose for the pocket we actually reach for.
    const pocket = inside ? pocketAt(inside[0]!) : at;
    const height = pocket[1] - groundHeight(pocket[0], pocket[2]);
    const looseSpeed =
      this.touched &&
      !inAir &&
      velocity &&
      t - this.free.get(role)! >= REACT + (getMotionInfo("field_ground").markers.catch ?? 0.5)
        ? Math.hypot(velocity[0], velocity[2])
        : undefined;
    const where = { height, scale: actor.scale, gloveSide, falls, sudden, looseSpeed };
    const usual = takesWith({ inAir, effort: step.effort }, where);
    // Whoever drops it stops for it instead of running on.
    const drops = usual === "field_catch_run" && step.type === "misplayed";
    const motion = step.skid
      ? step.skid.kind === "slide"
        ? "field_slide"
        : "field_dive"
      : drops
        ? takesWith({ inAir, effort: "routine" }, where)
        : usual;
    // An unassisted out keeps the glove on the same player until the force.
    // A throw from the knees has its own release and can interrupt the dive.
    const carry =
      step.type === "fielded" &&
      step.skid?.kind === "dive" &&
      this.play.steps
        .slice(this.play.steps.indexOf(step) + 1)
        .find(
          (s) =>
            s.type === "out" ||
            s.type === "threw" ||
            s.type === "fielded" ||
            s.type === "misplayed",
        );
    const recoverBy =
      carry &&
      carry.type === "out" &&
      carry.out.how === "force" &&
      carry.out.credit.at(-1) === step.by &&
      step.skid &&
      (carry.out.call?.contactTick ?? carry.out.tick) > step.skid.stand
        ? this.clock(step.skid.stand)
        : undefined;
    const there = way.find(({ at: spot, t: when }) => when >= t || distance(spot, stands) < 0.5)!.t;
    pursue(draft, role, {
      t0: this.free.get(role)!,
      t,
      at: pocket,
      motion,
      there,
      recoverBy,
      pace: FULL_TILT,
      falls: step.type === "fielded" ? falls * LONGER : 0,
      yaw:
        step.skid?.kind === "slide"
          ? yawToward(actor.setsOffFrom(this.free.get(role)!).at, [at[0], at[2]])
          : recovering || back
            ? yaw
            : undefined,
      watch: back ?? undefined,
      // Place a backhand beyond the diving shoulder so the elbow can fold
      // without pulling the pocket short of the recorded ball.
      target: step.skid?.kind === "dive" && !gloveSide ? [-1.72, 0.29, 0.23] : undefined,
    });
    this.faces = back && step.type === "fielded" ? { role, since: t } : null;
    if (recovering && motion === "field_ground") {
      // On an immediate second chance, finish turning while still low.
      // Spreading this turn over the whole clip turns the glove away at pickup.
      const clips = actor.track.segments;
      const pickup = clips.findIndex((s) => s.motion === motion && s.t0 <= t && t < s.t1);
      const previous = clips[pickup - 1];
      if (previous?.motion === "field_slide" && t - previous.t1 > 0.1) {
        actor.face(previous.t1, [at[0], at[2]], t - previous.t1);
      }
    }
    if (step.skid) {
      this.skid(role, t, step.skid.stand);
    }
    const secured = step.type === "fielded";
    const control = step.skid ? this.clock(step.tick) : t;
    // On a tipped fly the first glove frees runners to leave. Possession,
    // the camera and the out signal belong to whoever completes the catch.
    if (!this.first || (recovering && inAir && secured && !this.first.caught))
      this.first = {
        role,
        t: this.first?.t ?? t,
        control,
        at,
        caught: inAir && secured,
        motion: secured ? motion : null,
      };
    this.touched = true;
    this.lastSeen = at;
    const info = getMotionInfo(motion);
    const rest = info.duration - (info.markers.catch ?? 0);
    this.free.set(
      role,
      step.skid
        ? this.clock(step.skid.stand) - (secured ? 0 : 0.5)
        : t + (motion === "field_dive" ? rest : FREE.catch),
    );
    if (step.type === "misplayed") {
      this.loose = control;
      if (inside && step.deflection) {
        this.jumpsOut(role, inside, t);
        this.loosePath = step.deflection;
      } else if (step.deflection) {
        if (control > t) {
          draft.hold(t, role, "glove");
          const first = step.deflection.points[0]!;
          this.lastSeen = [first[1], Math.max(BALL_RADIUS, first[2]), first[3]];
          actor.reach("glove", control, this.lastSeen, Math.min(0.14, control - t));
        } else draft.drop(t, role);
        this.loosePath = step.deflection;
      } else if (!step.untouched) draft.drop(t, role);
      if (step.deflection && motion === "field_slide") {
        const seen = step.deflection.points
          .filter(([tick]) => tick <= TICKS)
          .map(([tick, x, y, z]) => ({ t: this.loose + tick / TICKS, at: [x, y, z] as Vec3 }));
        if (seen.length) (actor.track.spills ??= []).push(seen);
      }
      draft.sound(t, "glove_catch", at, 0.35);
      return;
    }
    draft.hold(t, role, "glove");
    draft.sound(t, "glove_catch", at, 0.75);
    this.holder = { role, since: control, stand: recoverBy };
  }

  /**
   * Where a ball on the ground comes from when that isn't home: off the wall or a base. For one that
   * lies there, a point beyond it, seen by whoever ran after it. Nobody turns his back on a ball to
   * pick it up. Null for a ball from the infield side.
   */
  private comesBack(role: DefensivePosition, t: number, at: Vec3): GroundPoint | null {
    const [{ at: before }] = partOf(this.whole(), t - READS, t);
    const spot: GroundPoint = [at[0], at[2]];
    const seen: GroundPoint = [before[0], before[2]];
    const here = this.live.draft.get(role).setsOffFrom(this.free.get(role)!).at;
    const lies = distance(seen, spot) < READS * LIES;
    const from = lies ? here : spot;
    const to = lies ? spot : seen;
    const metres = distance(from, to);
    if (metres < 0.05) return null;
    const far = (n: 0 | 1): number => spot[n] + ((to[n] - from[n]) / metres) * LOOKS_TO;
    const source: GroundPoint = [far(0), far(1)];
    const aside = Math.abs(turnBy(0, yawToward(spot, source) - yawToward(spot, HOME), 1));
    return aside > FROM_BEHIND ? source : null;
  }

  /** Whether the catcher is still on his knees, where he went down for the pitch. */
  private kneels(t: number): boolean {
    const { segments } = this.live.draft.get("C").track;
    return segments.some((s) => s.motion === "catcher_block" && s.t0 < t && t < s.t0 + KNEELS);
  }

  private inAirAt(t: number): boolean {
    return this.play.path !== null && t < this.clock(this.play.path.lands);
  }

  /** The ball goes through the glove as the engine recorded it, from `t` on, and pushes it along. */
  private jumpsOut(role: DefensivePosition, glove: readonly GloveMoment[], t: number): void {
    const { until, to } = jumpOut(this.live.draft, role, glove, t);
    this.loose = until;
    this.lastSeen = to;
  }

  /** The motion clip provides the reach. Beyond contact the measured ground
   * travel follows the field surface, including lateral movement. */
  private skid(role: DefensivePosition, at: number, stand: number): void {
    const actor = this.live.draft.get(role);
    const way = this.wayFor(role);
    const start = spotOn(way, at);
    const end = this.clock(stand);
    const path = actor.track.path;
    const body = actor.setsOffFrom(at).at;
    const finish = spotOn(way, end);
    const sliding = actor.track.segments.some(
      (s) => s.motion === "field_slide" && s.t0 < at && s.t1 >= at,
    );
    const travel = distance(start, finish);
    // With enough room to stop, take up the reach over distance. A short
    // skid or a dive may land behind the glove or double back.
    const forward =
      (body[0] - start[0]) * (finish[0] - start[0]) + (body[1] - start[1]) * (finish[1] - start[1]);
    const gliding = sliding && travel > 2 * distance(body, start) && forward > 0;
    // The glove can lead the tracked centre by a full stride at impact.
    // Blend that offset away through the skid and count the clip's own
    // travel only once. Keep the paired path keys at its exit intact.
    const drift = (time: number) => {
      const now = spotOn(way, time);
      const here = actor.setsOffFrom(time).at;
      const fraction = gliding ? Math.min(1, distance(start, now) / travel) : 0;
      const fade = gliding
        ? 1 - (fraction * (1 + fraction)) / 2
        : 1 - Math.min(1, Math.max(0, (time - at - 0.2) / Math.max(0.2, end - at - 0.4)));
      return [
        now[0] - here[0] + (body[0] - start[0]) * fade,
        now[1] - here[1] + (body[1] - start[1]) * fade,
      ] as const;
    };
    const keys = [at, ...way.filter((p) => p.t > at && p.t < end).map((p) => p.t), end]
      .filter((t) => !path.some((k) => k.t === t))
      .map((t) => ({ t, ...actor.where(t) }))
      .concat(
        path
          .filter((k) => k.t >= at && k.t <= end)
          .map((k) => ({ ...k, yaw: k.yaw ?? actor.where(k.t).yaw })),
      )
      .sort((a, b) => a.t - b.t)
      .map((k) => {
        const [x, z] = drift(k.t);
        return { ...k, at: [k.at[0] + x, k.at[1] + z] as GroundPoint };
      });
    const [dx, dz] = drift(end);
    const approach = slideApproach(actor, way, this.free.get(role)!, at, gliding ? travel : 0);
    actor.track.path = [
      ...approach,
      ...keys,
      ...path
        .filter((k) => k.t > end)
        .map((k) => ({ ...k, at: [k.at[0] + dx, k.at[1] + dz] as GroundPoint })),
    ];
  }

  /** A dive or a leap that comes up empty. */
  private miss(
    role: DefensivePosition,
    t: number,
    how: "dive" | "leap",
    skid?: StepOf<"missed">["skid"],
  ): void {
    const { draft } = this.live;
    const way = this.wayFor(role);
    const close = partOf(this.whole(), t - 0.6, t)
      .map((key) => ({ ...key, far: distance([key.at[0], key.at[2]], spotOn(way, key.t)) }))
      .sort((a, b) => a.far - b.far)[0];
    if (close.far > 4) return;
    const motion =
      how === "leap" ? "field_leap" : skid?.kind === "slide" ? "field_slide" : "field_dive";
    const actor = draft.get(role);
    const stands = spotOn(way, close.t);
    const yaw =
      skid?.kind === "slide"
        ? yawToward(actor.setsOffFrom(this.free.get(role)!).at, [close.at[0], close.at[2]])
        : yawToward(stands, HOME);
    const lead = getMotionInfo(motion).markers.catch ?? 0.5;
    const target = actor.spotFor(motion, "catch", close.at, yaw);
    const from = this.free.get(role)!;
    const metres = distance(actor.setsOffFrom(from).at, target);
    const k = Math.max(0, 1 - SHORT / Math.max(SHORT, metres));
    const here = actor.setsOffFrom(from).at;
    const spot: GroundPoint = [
      here[0] + (target[0] - here[0]) * k,
      here[1] + (target[1] - here[1]) * k,
    ];
    const t1 = close.t - lead;
    if (t1 <= from + 0.1 || (metres * k) / (t1 - from) > 8) return;
    actor.go({ t0: from, t1, via: [spot], carry: true });
    actor.settleFacing(t1, yaw, 0.3);
    const end = actor.sync({ motion, marker: "catch", at: close.t });
    if (skid) this.skid(role, close.t, skid.stand);
    this.free.set(role, skid ? this.clock(skid.stand) : end);
  }

  /** What becomes of a throw: who has it next, or that it got away. */
  private throwFrom(step: StepOf<"threw">, rest: RecordedStep[]): void {
    const { draft } = this.live;
    const from = this.roles.get(step.by);
    if (!from) return;
    const release = this.clock(step.tick);
    if (step.fromKnees) (draft.get(from).track.kneeThrows ??= []).push(release);
    const next = rest.find(
      (one): one is StepOf<"fielded" | "misplayed" | "struck"> =>
        one.type === "fielded" || one.type === "misplayed" || one.type === "struck",
    );
    this.turnsBack(from, step.to, release);
    this.holder = null;
    this.loose = release;
    const wild =
      next?.type === "struck" ||
      (next?.type === "misplayed" && (next.how === "throw" || next.untouched));
    const to = next && next.type !== "struck" && this.roles.get(next.by);
    if (!next || next.type === "struck" || !to || wild || to === from) {
      // A missed glove never changes the direction of a throw. Carry the
      // original flight through the miss until recovery or the end of play.
      if (wild) this.loosePath = step.path;
      if (wild && step.to === 1) this.expects(from, { release, arrive: this.clock(next.tick) });
      const target = typeof step.to === "number" ? bagSpot((step.to - 1) as Bag) : HOME;
      const thrower = draft.get(from);
      const turning = this.pivots?.role === from ? this.pivots : null;
      this.pivots = null;
      if (turning) {
        // The turn at the bag throws it.
        const leaves = Math.max(release, turning.release);
        draft.passToHand(from, leaves);
        this.loose = leaves;
        this.lastSeen = thrower.hand("throwing", leaves);
        this.free.set(from, leaves + FREE.throw);
        if (!next) this.fliesOut();
        return;
      }
      thrower.halt(release - THROW_SET);
      thrower.face(
        release - THROW_SET,
        yawToward(thrower.where(release - THROW_SET).at, target),
        0.3,
      );
      thrower.sync({ motion: this.throwsWith(from, release), marker: "release", at: release });
      draft.passToHand(from, release);
      this.lastSeen = thrower.hand("throwing", release);
      this.free.set(from, release + FREE.throw);
      if (!next) this.fliesOut();
      return;
    }
    this.receive({ from, to, release, step, next, rest });
  }

  /** It bounces off a runner, and from there it lies loose. He runs on as he did. */
  private strikes({ path, runner }: StepOf<"struck">): void {
    if (!path) return;
    const t = this.clock(path.startTick);
    const move = this.live.event.moves.find(({ playerId }) => playerId === runner);
    this.lastSeen = this.flies(t, true, move && roleOf(move));
    this.loose = t;
    this.loosePath = path;
  }

  /** With the ball in the glove he turns away from the wall, so that he is round when he throws. */
  private turnsBack(from: DefensivePosition, to: StepOf<"threw">["to"], release: number): void {
    const faced = this.faces;
    this.faces = null;
    if (faced?.role !== from) return;
    const mate = typeof to === "number" ? null : this.roles.get(to);
    const target =
      typeof to === "number"
        ? bagSpot((to - 1) as Bag)
        : mate
          ? spotOn(this.wayFor(mate), release)
          : HOME;
    const starts = faced.since + CLOSES;
    const set = release - THROW_SET;
    if (set <= starts) return;
    const actor = this.live.draft.get(from);
    // His feet bring him round. Hips that also set up for the throw would whip round.
    actor.keepsBall(starts);
    actor.face(starts, target, set - starts);
  }

  /** Out of the crouch, a catcher who has the pitch comes up throwing. */
  private throwsWith(role: DefensivePosition, release: number): MotionName {
    if (role !== "C") return "field_throw";
    // Off his knees after a block he pops up into it, too.
    const popsUp = this.kneels(release - POP_UP) || (!this.play.path && !this.first);
    return popsUp ? "catcher_throw" : "field_throw";
  }

  /** Take the last step of a charge through the pickup. Keep the glove where it met
   * the ball and leave the final plant and delivery to the throwing motion. */
  private gather(role: DefensivePosition, target: GroundPoint, release: number): void {
    const first = this.first;
    if (
      first?.role !== role ||
      first.control !== first.t ||
      !first.motion ||
      !GATHERS_FROM.has(first.motion)
    )
      return;
    // Let the glove close. Finish a tick before the thrower turns and sets.
    const start = first.control + 0.08;
    const set = release - THROW_SET;
    const end = Math.min(set - 1 / TICKS, start + 0.44);
    const way = this.wayFor(role);
    const here = spotOn(way, first.control);
    const after = spotOn(way, set);
    const ran = distance(here, after);
    // Infielders also need a braking step on a hard running pickup. A routine
    // stop already ends with the feet in position for the throw.
    if (!role.endsWith("F") && (first.motion !== "field_ground" || ran <= GATHER_STEP)) return;
    if (end - start < (ran > GATHER_STEP ? 0.2 : 0.28)) return;
    // Out of a sprint he goes on for longer than there is time to show.
    const travel = Math.min(ran, GATHER_STEP, (end - start) * GATHER_PACE);
    if (travel < 0.18) return;
    // A short retreat or sideways chase does not carry into the throw. A sprint carries him on.
    const forward = yawToward(here, target);
    const heading = yawToward(here, after);
    if (ran <= GATHER_STEP && Math.cos(heading - forward) < 0.7) return;
    const actor = this.live.draft.get(role);
    const { at } = actor.where(start);
    const to = offsetBy(at, heading, 0, travel);
    // A short move into the ready stance lets the footwork solver lift each
    // cleat in turn. A jog this short would leave a foot in mid-stride.
    actor.go({ t0: start, t1: end, via: [to], gait: "field_ready", then: "field_ready" });
    actor.settleFacing(end, forward, end - start);
  }

  /** A non-force runner has only just beaten the throw. The sweep still follows the catch. */
  private lateSwipe(bag: Bag, tick: number): boolean {
    if (bag !== 1 && bag !== 2) return false;
    const { touch, catch: takes } = getMotionInfo("field_tag").markers;
    const sweep = (touch! - takes!) * TICKS;
    return this.play.steps.some((step) => {
      if (step.type !== "touched" || step.bag !== bag + 1) return false;
      if (tick < step.tick || tick - step.tick > sweep) return false;
      const move = this.live.event.moves.find((m) => m.playerId === step.runner);
      return (
        move?.to === bag && move.from !== bag && slideFor(this.live, move, bag)?.against === "throw"
      );
    });
  }

  /** Where the glove met a sliding runner. */
  private slideTag(call: BagCall): Vec3 | undefined {
    const slid = this.play.track.slides?.some(
      (s) => s.runner === call.runner && s.bag === call.bag && s.start <= call.contactTick,
    );
    return slid && call.tagPoint ? [...call.tagPoint] : undefined;
  }

  /** Over to first for a throw, the same whether it will be a good one or not. */
  private comesToFirst(
    actor: ActorDraft,
    way: Stop[],
    {
      starts,
      until,
      planted,
      yaw,
    }: { starts: number; until: number; planted: GroundPoint; yaw: number },
  ): void {
    const near = distance(actor.setsOffFrom(starts).at, planted);
    const close = way.every(
      ({ t, at }) => t < starts || t > until || distance(at, planted) < STEPS_OVER,
    );
    const t0 = starts + SEES_IT;
    if (close && near < STEPS_OVER && until - t0 > 0.2) {
      if (near > 0.25)
        actor.shuffle({ t0, t1: Math.min(until, t0 + 0.4 + near / 2), to: planted, yaw });
      return;
    }
    follow(actor, comesRound(way, planted, yaw), {
      from: starts,
      until,
      spot: planted,
      yaw,
      then: "stand",
      brakeAtTurns: true,
    });
    const run = actor.track.segments[actor.track.segments.length - 2];
    if (near <= 2 || !isLocomotion(run.motion)) return;
    const over = turnBy(0, yaw - actor.where(run.t1).yaw, 1);
    const reverses = Math.abs(over) > LAST_STEP + Math.PI / 2;
    const rest = Math.sign(over) * Math.min(Math.abs(over), reverses ? Math.PI / 2 : LAST_STEP);
    // Turning almost back toward the infield while the stride is still
    // long crosses the feet. Open up as that stride shortens under braking.
    const turn = Math.abs(over - rest);
    const strides = reverses ? Math.max(QUICK_STEP, turn / 5) : LAST_STRIDES;
    actor.settleFacing(run.t1, yaw - rest, strides);
    // The rest before he puts a foot back for the stretch, or his legs would cross in it.
    actor.face(run.t1, yaw, Math.max(QUICK_STEP, Math.abs(rest) / 4, until - run.t1));
  }

  /** Whoever covers first cannot know yet that a throw will get away: he comes for it all the same. */
  private expects(
    from: DefensivePosition,
    { release, arrive }: { release: number; arrive: number },
  ): void {
    const bagAt = bagSpot(0);
    const far = (one: DefensivePosition): number =>
      distance(bagAt, spotOn(this.wayFor(one), arrive));
    const [role] = DEFENSIVE_POSITIONS.filter((one) => one !== from).sort(
      (x, y) => far(x) - far(y),
    );
    if (far(role) >= COVERS) return;
    const way = this.wayFor(role);
    const actor = this.live.draft.get(role);
    const lead = getMotionInfo("field_stretch_first").markers.catch ?? 0.5;
    const [starts, until] = [this.free.get(role)!, arrive - lead - 0.05];
    const bag = inFrontOf(0);
    const metres = distance(actor.setsOffFrom(starts).at, bag);
    this.awaits.push({ role, t: arrive });
    if (metres > 2 && metres > (until - starts) * RUNS_ONTO) {
      // On the run, as he would take a good one.
      actor.go({ t0: starts, t1: arrive, via: [bag], carry: true, gait: "run" });
      actor.coast(arrive, SLOWS_DOWN);
      actor.loop("stand", arrive + SLOWS_DOWN);
      this.free.set(role, arrive + SLOWS_DOWN);
      return;
    }
    const yaw = yawToward(bag, this.live.draft.get(from).where(release).at);
    const planted = stretchAtFirst(actor, { yaw, lead });
    this.comesToFirst(actor, way, { starts, until, planted, yaw });
    this.free.set(role, Math.max(starts, until));
  }

  private receive({
    from,
    to,
    release,
    step,
    next,
    rest,
  }: {
    from: DefensivePosition;
    to: DefensivePosition;
    release: number;
    step: StepOf<"threw">;
    next: StepOf<"fielded" | "misplayed">;
    rest: RecordedStep[];
  }): void {
    const { draft } = this.live;
    const secured = next.type === "fielded";
    const arrive = this.clock(next.tick);
    const catcher = draft.get(to);
    const way = this.wayFor(to);
    const engineSpot = spotOn(way, arrive);
    const bag = typeof step.to === "number" ? ((step.to - 1) as Bag) : nearestBag(engineSpot);
    const covers = bag !== null && distance(bagSpot(bag), engineSpot) < COVERS;
    // A bobbled relay cannot be turned or tagged before a separate recovery.
    const later = secured ? rest.slice(rest.indexOf(next) + 1) : [];
    const throwsOn = later.find(
      (one): one is StepOf<"threw"> => one.type === "threw" && one.by === next.by,
    );
    const onward =
      covers && typeof throwsOn?.to === "number" ? bagSpot((throwsOn.to - 1) as Bag) : undefined;
    const turns = onward !== undefined && this.clock(throwsOn!.tick) - arrive < TURNS;
    const tagged = later.some(
      (one) =>
        one.type === "out" && one.out.how === "tag" && this.clock(one.out.tick) - arrive < 0.8,
    );
    const physicalTag = this.play.track.calls?.find(
      (call) =>
        call.by === next.by &&
        call.kind === "tag" &&
        call.contactTick >= next.tick &&
        call.contactTick < next.tick + TICKS,
    );
    const swipe =
      covers &&
      secured &&
      !turns &&
      (physicalTag || tagged || (!throwsOn && this.lateSwipe(bag, next.tick)));
    // A throw well behind a slide into third does not pull the receiver
    // through the runner to the home-plate side. Pull up on the outfield side.
    const clearThird =
      covers &&
      bag === 2 &&
      secured &&
      !swipe &&
      !throwsOn &&
      !later.some((s) => s.type === "out" && s.out.at === 3) &&
      this.play.track.slides?.some(
        (s) =>
          s.bag === 3 &&
          s.way === 1 &&
          s.contact !== undefined &&
          next.tick - (s.retouch ?? s.contact) > TICKS / 2,
      );
    const third = bagSpot(2);
    if (secured && !step.fromKnees && this.play.steps.find((s) => s.type === "threw") === step)
      this.gather(from, engineSpot, release);
    const thrownFrom = draft.get(from).where(release).at;
    // The trailing hip travels outside the shoe's path on a hook. Leave
    // a step of clearance for the runner to turn and reach back.
    const spot: GroundPoint = clearThird
      ? [third[0] - 0.5, third[1] - 1.65]
      : turns
        ? pivotSpot(catcher, { bag: bag!, from: thrownFrom, onward: onward! })
        : covers
          ? inFrontOf(bag!)
          : engineSpot;
    const near = distance(thrownFrom, spot) < TOSS;
    const shortHop = step.path && step.path.lands < next.tick - step.tick;
    const inside = next.type === "misplayed" ? next.glove : undefined;
    const first = next.type === "misplayed" ? next.deflection?.points[0] : undefined;
    const tip: Vec3 | undefined = inside
      ? pocketAt(inside[0])
      : first && [first[1], first[2], first[3]];
    const deflectedAt = tip?.[1];
    const receiveMotion: MotionName =
      shortHop || (deflectedAt !== undefined && deflectedAt < LOW)
        ? "field_ground"
        : deflectedAt !== undefined && deflectedAt < 1.6
          ? "field_catch_chest"
          : "field_catch_high";
    const catchMotion: MotionName = turns
      ? "field_pivot"
      : swipe
        ? "field_tag"
        : // One that he drops is where the engine has it, close to the bag: no stretch reaches it there.
          covers && bag === 0 && !inside
          ? "field_stretch_first"
          : receiveMotion;
    const lead = getMotionInfo(catchMotion).markers.catch ?? 0.5;
    const starts = this.free.get(to)!;
    const until = arrive - lead - 0.05;
    const metres = distance(catcher.setsOffFrom(starts).at, spot);
    // Late back to the bag, such as a first baseman who threw to second himself.
    const onTheRun =
      covers && !turns && !tagged && metres > 2 && metres > (until - starts) * RUNS_ONTO;
    const point = swipe && physicalTag && !onTheRun && this.slideTag(physicalTag);
    const stance = point
      ? stanceForTag(catcher, { point, cover: spot, from: thrownFrom })
      : undefined;
    let runUntil = arrive;
    if (onTheRun) {
      // A pitcher can catch the toss a stride before the force. Put the hips over
      // the infield corner at the recorded plant, leaving the outside for the runner.
      const force =
        to === "P" &&
        secured &&
        bag === 0 &&
        !swipe &&
        !throwsOn &&
        this.play.track.calls?.find(
          (call) =>
            call.by === next.by &&
            call.kind === "force" &&
            call.bag === 1 &&
            call.contactTick >= next.tick &&
            call.contactTick < next.tick + TICKS * ONE_STRIDE,
        );
      // A tag up the line still takes the throw short of the bag.
      let receive = physicalTag?.tagPoint ? engineSpot : spot;
      if (force) {
        runUntil = this.clock(force.contactTick);
        catcher.track.firstBaseTouch = runUntil;
        receive = [FIRST[0] + 2 * bagInset(1), FIRST[1]];
      }
      catcher.go({ t0: starts, t1: runUntil, via: [receive], carry: true, gait: "run" });
      catcher.coast(runUntil, SLOWS_DOWN);
      catcher.sync({ motion: "field_catch_run", marker: "catch", at: arrive, then: "jog" });
      catcher.loop("stand", runUntil + SLOWS_DOWN);
    } else {
      const yaw = stance?.yaw ?? yawToward(spot, thrownFrom);
      const planted =
        stance?.at ??
        (catchMotion === "field_stretch_first"
          ? stretchAtFirst(catcher, { yaw, lead })
          : tip
            ? catcher.spotFor(catchMotion, "catch", tip, yaw)
            : spot);
      if (catchMotion === "field_stretch_first")
        this.comesToFirst(catcher, way, { starts, until, planted, yaw });
      else {
        const approach = clearThird
          ? way.filter((p) => distance(p.at, third) > distance(spot, third))
          : way;
        follow(catcher, approach, { from: starts, until, spot: planted, yaw, then: "field_ready" });
      }
    }
    const pivoting = this.pivots?.role === from ? this.pivots : null;
    const leaves = pivoting
      ? Math.min(Math.max(release, pivoting.release), arrive - 0.25)
      : Math.min(release, arrive - 0.15);
    const target = draft.throwTo({
      stillComing: true,
      secured,
      into: inside && { pocket: pocketAt(inside[0]), ball: onField(inside[0].ball) },
      from,
      to,
      release: leaves,
      arrive,
      path:
        step.path && next.tick > step.tick
          ? (hand, glove) =>
              recordedThrow(
                step.path!,
                (next.tick - step.tick) / TICKS,
                leaves,
                arrive,
                hand,
                glove,
              )
          : undefined,
      throwMotion: pivoting ? null : near ? "field_toss" : this.throwsWith(from, release),
      catchMotion: onTheRun ? null : catchMotion,
      catchYaw: stance?.yaw,
      onward: turns ? onward : undefined,
    });
    const { catch: takes = 0, release: lets = 0 } = getMotionInfo("field_pivot").markers;
    this.pivots = turns ? { role: to, release: arrive + lets - takes } : null;
    this.free.set(from, leaves + FREE.throw);
    const busy = turns ? lets - takes + FREE.throw : onTheRun ? SLOWS_DOWN : FREE.catch;
    // The fielder can react to a bobble without finishing a clean catch.
    this.free.set(to, runUntil + (secured ? busy : FREE.deflection));
    if (swipe && !onTheRun) {
      const { touch = 0.68, catch: gets = 0.36 } = getMotionInfo("field_tag").markers;
      const [x, z] = edgeOf(bag!);
      if (!physicalTag?.tagPoint) catcher.reach("glove", arrive + touch - gets, [x, 0.25, z], 0.3);
      this.free.set(to, arrive + 1.1);
    }
    this.lastSeen = target;
    if (secured) {
      this.holder = { role: to, since: arrive };
      if (covers) this.atBags.push({ bag: bag!, t: arrive });
    } else {
      this.loose = arrive;
      if (inside) this.jumpsOut(to, inside, arrive);
      this.loosePath = next.deflection;
    }
    this.taken = next;
  }

  /** A turn at a bag in progress: the ball leaves in the same movement. */
  private pivots: { role: DefensivePosition; release: number } | null = null;
  /** Throws that somebody waited for at a bag and that got away. */
  private awaits: { role: DefensivePosition; t: number }[] = [];
  /** The step that a throw already told. */
  private taken: RecordedStep | null = null;

  /** Round toward where they are headed first, or the first strides would cross their legs. */
  private stepsRound(
    actor: ActorDraft,
    t: number,
    { to, by, caught }: { to: GroundPoint; by: number; caught: number },
  ): number {
    const { at, yaw } = actor.where(t);
    const round = turnBy(0, yawToward(at, to) - yaw, 1);
    const over = Math.abs(round) - OPENS_UP;
    if (over <= 0) return t;
    actor.loop("stand", t);
    // On a high catch the hips can start opening while the arms come down.
    // Otherwise the whole turn lands on top of the change into standing.
    const high = actor.track.segments.some(
      (s) => s.motion === "field_catch_high" && s.t0 <= caught && s.t1 >= t,
    );
    const start = high ? Math.min(t, caught + 0.16) : t;
    return actor.face(start, yaw + Math.sign(round) * over, Math.max(t + QUICK_STEP, by) - start);
  }

  /** An out on the bases, and whoever had to carry the ball there. */
  private retire({ out }: StepOf<"out">, rest: RecordedStep[]): void {
    if (out.how === "strikeout" || out.how === "caught" || out.how === "infieldFly") return;
    const t = this.clock(out.call?.contactTick ?? out.tick);
    this.outs.push({ id: out.id, t, how: out.how, bag: out.at && ((out.at - 1) as Bag) });
    const { holder } = this;
    if (!holder || t - holder.since < ONE_STRIDE) return;
    const { draft } = this.live;
    const actor = draft.get(holder.role);
    const spot = out.at ? edgeOf((out.at - 1) as Bag) : spotOn(this.wayFor(holder.role), t);
    // A routine pickup can flow into a run. A recorded skid must first play
    // through the recovery, even when the fielder makes the out himself.
    const from = holder.stand ?? Math.min(this.free.get(holder.role)!, holder.since + GATHERS);
    const metres = distance(actor.setsOffFrom(from).at, spot);
    if (metres > 0.4) {
      actor.keepsBall(from);
      const t0 = this.stepsRound(actor, from, {
        to: spot,
        by: t - metres / HURRIES,
        caught: holder.since,
      });
      const quickest = t0 + metres / SPRINTS;
      actor.go({ t0, t1: Math.max(t, quickest), via: [spot], turnIn: COMES_ROUND });
    }
    // On screen a hard run to the bag can end just after the engine's out.
    const done = Math.max(t + 0.1, from, actor.arrival);
    this.free.set(holder.role, done);
    const goesOn = rest.some((step) => step.type === "threw" || step.type === "out");
    if (!out.at) {
      // Somebody tagged on the way in still slides to where they stand.
      const tagged = out.call?.kind === "tag" && ((out.call.bag - 1) as Bag);
      if (tagged && !goesOn && distance(actor.where(done).at, bagSpot(tagged)) < ON_TOP)
        this.stepsOff(holder.role, tagged, done + UNTIL_CALLED);
      return;
    }
    const bag = (out.at - 1) as Bag;
    this.atBags.push({ bag, t });
    // The runner still comes through at full speed: with nothing left to throw they get off the bag.
    if (out.how !== "force" || goesOn) return;
    // On a close one they stay as they are until the call, as they would if the runner were safe.
    const runner = spotOn(wayOf(this.play.track, out.id, this.live.contactAt), t);
    const close = distance(runner, bagSpot(bag)) < CLOSE_CALL;
    this.stepsOff(holder.role, bag, done + (close ? UNTIL_CALLED : BOTH_FEET));
  }

  /** Off the bag in side steps, out of the way of whoever comes in. */
  private stepsOff(role: DefensivePosition, bag: Bag, t0: number): void {
    const actor = this.live.draft.get(role);
    const { at, yaw } = actor.where(t0);
    const to = offBag(bag);
    const t1 = t0 + slideSeconds(distance(at, to));
    actor.shuffle({ t0, t1, to, yaw });
    this.free.set(role, t1);
  }

  /** For a bunt they come in as soon as the bat is held out. */
  private comeIn(): void {
    const { draft, contactAt } = this.live;
    for (const role of DEFENSIVE_POSITIONS) {
      const [first] = this.wayFor(role);
      const actor = draft.get(role);
      const metres = first ? distance(actor.where(contactAt).at, first.at) : 0;
      if (role === "P" || role === "C" || metres < 1.5) continue;
      const t0 = contactAt + REACT - metres / 5 - 0.4;
      actor.go({ t0, t1: contactAt + REACT, via: [first.at], carry: true });
    }
  }

  /** Everything the defense did, in order. */
  run(): void {
    const { steps } = this.play;
    if (this.live.event.contact === "bunt") this.comeIn();
    steps.forEach((step, i) => {
      if (step === this.taken) return;
      if (step.type === "out") return this.retire(step, steps.slice(i + 1));
      if (step.type === "threw") return this.throwFrom(step, steps.slice(i + 1));
      if (step.type === "struck") return this.strikes(step);
      if (step.type === "touched" || step.type === "ballOver" || step.type === "fell") return;
      const role = this.roles.get(step.by);
      if (!role) return;
      if (step.type === "missed")
        return this.miss(role, this.clock(step.tick), step.how, step.skid);
      // A throw that got away is told by where the ball goes.
      if (step.type === "misplayed" && (step.how === "throw" || step.untouched)) return;
      this.take(role, step);
    });
    if (this.loosePath) this.fliesOut();
    for (const call of this.play.track.calls ?? []) {
      const defender = this.roles.get(call.by);
      if (defender && call.tagPoint) {
        const actor = this.live.draft.get(defender);
        const t = this.clock(call.contactTick);
        const point = this.slideTag(call);
        // If the runner arrived after the authored swipe, the clip is
        // already standing back up. Release gradually from the recorded touch.
        const late =
          point &&
          actor.track.segments.some(
            (s) =>
              s.motion === "field_tag" &&
              t < s.t1 &&
              t >= s.t0 - s.offset + getMotionInfo(s.motion).markers.touch!,
          );
        // A pitcher is still braking as he reaches across the line. Let
        // the hips recover over the running catch instead of snapping back.
        const running = actor.track.segments.some(
          (s) => s.motion === "field_catch_run" && s.t0 <= t && t < s.t1,
        );
        const touch = point ?? call.tagPoint;
        // The engine lets a tag start at the chest, also after a catch overhead.
        const caught = steps.findLast(
          (one): one is StepOf<"fielded"> =>
            one.type === "fielded" && one.by === call.by && one.tick <= call.contactTick,
        );
        const since = caught ? this.clock(caught.tick) : -Infinity;
        const high = Math.max(0, actor.hand("glove", Math.min(t, since))[1] - touch[1]);
        const swung = Math.max(t, since + high / SWINGS);
        actor.reach("glove", swung, touch, late || running ? 0.35 : 0.17);
      }
    }
  }

  /** A ball that leaves the park, over the wall or on a bounce. Returns when it was gone. */
  leaves(tick: number): number {
    const { draft, contactAt } = this.live;
    const gone = this.clock(tick);
    const flies = legsThrough(this.batted);
    const lies = behindCenter(flies, gone);
    if (lies) {
      draft.fly(...lies.flies);
      draft.dead(lies.t, lies.at);
      return gone;
    }
    for (const [i, leg] of flies.entries()) {
      for (let t = Math.max(leg.t0, gone); t < leg.t1; t += 0.02) {
        const at = flightPosition(leg, t);
        const seat = handsNear(at[0], at[2]);
        // Nobody leans over the wall for one that a foul pole sent back.
        if (!seat || at[1] > seat[1] || distanceToWall(at[0], at[2]) > 0) continue;
        draft.fly(...bendInto(flies.slice(0, i + 1), t, seat));
        draft.dead(t, seat);
        return gone;
      }
    }
    const last = flies[flies.length - 1];
    const back = backOnField(last);
    if (back) {
      draft.fly(...flies, ...back);
      const end = back[back.length - 1];
      draft.dead(end.t1, end.kind === "roll" ? end.to : last.to);
      return gone;
    }
    // Down behind the wall, where nobody sits: it lies in a bullpen, or is gone behind the stands.
    if (-distanceToWall(last.to[0], last.to[2]) < BULLPEN.depth + 2) {
      const [x, y, z] = last.to;
      const ground = groundHeight(x, z) + BALL_RADIUS;
      const at: Vec3 = [x, ground, z];
      const falls = Math.sqrt((2 * Math.max(0, y - ground)) / GRAVITY);
      if (falls < 0.1) draft.fly(...flies.slice(0, -1), { ...last, to: at });
      else draft.fly(...flies, flight(last.t1, last.t1 + falls, last.to, at));
      const lies = falls < 0.1 ? last.t1 : last.t1 + falls;
      draft.dead(lies, at);
      return Math.max(gone, contactAt);
    }
    const below: Vec3 = [last.to[0], -1.5, last.to[2]];
    draft.fly(...flies, flight(last.t1, last.t1 + 0.4, last.to, below));
    draft.dead(last.t1 + 0.4, below);
    return Math.max(gone, contactAt);
  }

  /** No outfielder ends up in the fence, or in another one who went after the same ball. */
  private stopAtFence(): void {
    const { draft } = this.live;
    const out = (["LF", "CF", "RF"] as const).map((role) => ({ role, actor: draft.get(role) }));
    const endsAt = ({ track: { path } }: ActorDraft): GroundPoint => path[path.length - 1].at;
    const gets = (actor: ActorDraft): number =>
      actor.track.path.find(({ at }) => distance(at, endsAt(actor)) < 2)!.t;
    for (const { role, actor } of out) {
      const { ball } = draft;
      const throws = ball.flatMap((leg, i) =>
        leg.kind === "flight" && holds(ball[i - 1], role) ? [i] : [],
      );
      const stood = throws.map((i) => actor.where(ball[i].t0).at);
      brakeAtFence(actor, this.first?.role === role ? this.first.t : -Infinity);
      // The ball still leaves his hand, and is back on its way by the time somebody has it.
      throws.forEach((first, n) => {
        const { t0 } = ball[first];
        const { at } = actor.where(t0);
        const by = [at[0] - stood[n][0], at[1] - stood[n][1]];
        const next = ball.findIndex(({ kind }, i) => i > first && kind !== "flight");
        const legs = ball.slice(first, next < 0 ? undefined : next);
        const lands = legs[legs.length - 1].t1;
        const moved = ([x, y, z]: Vec3, t: number): Vec3 => {
          const left = (lands - t) / (lands - t0);
          return [x + by[0] * left, y, z + by[1] * left];
        };
        for (const leg of legs) {
          if (leg.kind !== "flight") continue;
          leg.from = moved(leg.from, leg.t0);
          leg.to = moved(leg.to, leg.t1);
        }
      });
    }
    // Whoever has the ball at some time has his own way.
    const had = (role: ActorRole): boolean => draft.ball.some((leg) => holds(leg, role));
    for (const { role, actor } of out)
      for (const { role: mate, actor: other } of out) {
        if (role === mate || had(role)) continue;
        const late = gets(actor) - gets(other) || (role > mate ? 1 : -1);
        if (late < 0 && !had(mate)) continue;
        if (distance(endsAt(actor), endsAt(other)) < 1.6)
          leaveItTo(actor, other, this.live.contactAt);
      }
  }

  /** Everybody goes on where the engine sent them once their own part is played. */
  goOn(): void {
    for (const role of DEFENSIVE_POSITIONS)
      follow(this.live.draft.get(role), this.wayBack(role), { from: this.free.get(role)! });
    const { draft, contactAt } = this.live;
    const ends = [...draft.actors.values()].map(({ track }) => track.path.at(-1)!.t);
    const caught = this.first?.caught ? this.first.t : Infinity;
    outOfTheWay(draft, {
      since: contactAt,
      until: Math.max(...ends) + 1,
      caught,
      awaits: this.awaits,
    });
    roomAtBag(this.live, this.free);
    this.stopAtFence();
  }
}

const holds = (leg: BallSegment | undefined, role: ActorRole): boolean =>
  leg?.kind === "held" && leg.by === role;

/** Everything from contact to the ball being dead, as the engine recorded it. */
export const playAsRecorded = (
  draft: ScriptDraft,
  event: PitchEvent,
  {
    play,
    delivery,
    vary,
    stage,
    pacing,
  }: { play: RecordedPlay; delivery: Delivery; pacing: Shown } & Pick<LiveBall, "vary" | "stage">,
): number => {
  const contactAt = delivery.cross;
  const live: LiveBall = { draft, event, contactAt, vary, stage, pacing };
  const batter = draft.get("batter");
  const pull = batter.where(contactAt).at[0] < 0 ? -1 : 1;
  const angle = ((play.launch?.spray ?? 0) * Math.PI) / 180;
  batter.aimSwing(contactAt, {
    aim: {
      pull: (angle * pull) / (Math.PI / 5),
      loft: LOFT[event.contact ?? "bunt"] ?? 0,
    },
  });
  const weak = event.contact === "weak_grounder" || event.contact === "pop_up";
  const sound = event.contact === "bunt" ? "bat_bunt" : weak ? "bat_weak" : "bat_solid";
  draft.sound(contactAt, sound, delivery.crossing, 1);
  hearStrikes(draft, play.path, contactAt);

  const spots = new Map(
    DEFENSIVE_POSITIONS.map((role) => [role, draft.get(role).where(contactAt).at] as const),
  );
  const landing = play.path.points.find(([tick]) => tick >= play.path.lands);
  const lands: GroundPoint | null = landing ? [landing[1], landing[3]] : null;
  const chasedBy = (fielder: DefensivePosition) =>
    isChased(event, { fielder, lands }, spots.get(fielder)!);

  const defense = new Defense(live, play, { from: delivery.crossing });
  // Off a glove first, it is told like any other ball.
  const [handled] = play.steps.filter(({ type }) => HANDLED.has(type));
  const left = handled?.type === "ballOver" ? handled : null;
  const start = Math.max(0, delivery.release - 1);
  if (left) {
    const gone = defense.leaves(left.tick);
    defense.goOn();
    const wall = [play.path.points.find(([tick]) => tick >= left.tick) ?? play.path.points.at(-1)!];
    const under: GroundPoint = [wall[0][1], wall[0][3]];
    const fielder = (["LF", "CF", "RF"] as const)
      .map((role) => ({ role, far: distance(draft.get(role).where(gone).at, under) }))
      .sort((a, b) => a.far - b.far)[0].role;
    draft.hit = { toward: directionOf(angle), fielder, chased: chasedBy(fielder), great: null };
    if (event.result === "homerun") {
      // The pole is heard before the crowd is, as far out as it stands.
      draft.revealAt = onFoulPole(draft.ball) ? gone + CLANGS : gone;
      draft.highlight = [start, gone + 1.5];
      const over: Vec3 = [wall[0][1], wall[0][2], wall[0][3]];
      const segments = [flight(contactAt, gone, delivery.crossing, over)];
      const home = roundTheBases({ ...live, plan: { segments, fielder, clears: gone } });
      // Until it is gone, as on any ball. After that the infield steps back from the trot.
      outOfTheWay(draft, { since: contactAt, until: gone });
      return pacing === "fast" ? Math.min(home, gone + QUICK_TROT) : home;
    }
  } else defense.run();

  const { first } = defense;
  if (first) {
    const { role: fielder, at, motion } = first;
    const fielded = motion && { at, motion };
    const great = greatPlayOf(event, { fielder, fielded }, spots.get(fielder)!);
    draft.hit = { toward: directionOf(angle), fielder, chased: chasedBy(fielder), great };
    if (great) draft.significance = Math.max(draft.significance, GREATNESS[great]);
  }
  if (first?.caught)
    callCatch(draft, first.role, {
      t: first.control + 0.5,
      from: contactAt + MOVES_IN,
      at: [first.at[0], first.at[2]],
    });
  else if (first?.role.endsWith("F") !== false)
    callFair(draft, { angle, contactAt, landsAt: contactAt + play.path.lands / TICKS });

  const { settledAt, wonAt } = runAsRecorded(live, {
    play,
    caughtAt: first?.caught ? first.t : null,
    byInfield: first !== null && !first.role.endsWith("F"),
    atBags: defense.atBags,
    outs: defense.outs,
    earliest: delivery.release - 0.4,
  });
  runnersStepAround(draft, play.track, contactAt);
  defense.goOn();
  // The party at the plate waits for whoever ran all the way round.
  if (event.result === "homerun") draft.plateAt = settledAt;
  draft.revealAt = Math.max(settledAt, first?.caught ? first.control + 0.15 : 0);
  if (event.outs === 0 && wonAt !== null) draft.revealAt = Math.min(draft.revealAt, wonAt + 0.1);
  // The catch is called when it is made, and the runner when he gets there.
  if (first?.caught && callsCatch(event) && draft.revealAt - first.control > CALLS_APART)
    draft.cue({ t: first.control + 0.15, kind: "booth", beat: "caught" });
  cueOuts(draft, event, { outsAt: defense.outs.map(({ t }) => t), pacing });
  draft.highlight = [start, draft.revealAt + 1.2];
  const lastCatch = Math.max(
    ...draft.ball.map((b, i) => (b.kind === "held" && i ? b.t0 : 0)),
    first?.t ?? 0,
  );
  const over = Math.max(draft.revealAt + 1, lastCatch + 0.6, draft.call?.until ?? 0);
  const still = new Set<ActorRole>(DEFENSIVE_POSITIONS.filter((role) => role !== first?.role));
  keepApart(draft.actors.values(), {
    since: contactAt,
    until: over,
    movable: (role) => still.has(role),
  });
  // Whoever was put out walks round the fielders at the bag on the way in.
  const out = new Set(event.moves.filter(({ to }) => to === "out").map(roleOf));
  keepApart(draft.actors.values(), {
    since: contactAt,
    until: over + 4,
    movable: (role, motion) => out.has(role) && motion === "walk",
  });
  collide(draft, play, contactAt);
  return over;
};
