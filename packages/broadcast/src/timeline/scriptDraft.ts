import { catcherMaskOf } from "@blipit/league";
import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { yawToward } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { flight } from "@blipit/scene3d/timeline/ballistics";
import type { HandKind } from "@blipit/scene3d/timeline/sampling";
import { HAND_CHANGE, turnBy } from "@blipit/scene3d/timeline/sampling";
import type {
  ActorRole,
  ActorTrack,
  BallSegment,
  BattedDirection,
  Cue,
  Fieldwork,
  PitchGrip,
  Shot,
  SoundId,
} from "@blipit/scene3d/timeline/types";
import type { State } from "@feat/gameplay/context/index";
import type { PlayerCustomization } from "@feat/gameplay/context/playerTypes";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";

import type { ActorOptions } from "./actorDraft";
import { ActorDraft } from "./actorDraft";
import { BallDraft } from "./ballDraft";
import { ballHitsPole } from "./ballHitsPole";
import { handleBall } from "./ballInHand";
import { ballLands } from "./ballLands";
import { comesDown } from "./comesDown";
import { pocketed, stoppedByNet } from "./intoBigNet";
import { knockBack } from "./knockBack";
import { type Drop, offTheGlove } from "./offTheGlove";
import { onFoulPole } from "./offThePole";
import { openGloves, openTo } from "./openGloves";
import { overHeads, type ThrowSpan } from "./overHeads";
import { physiqueOf, type SavedPlayerLooks } from "./physique";
import type { PlayScript } from "./playScript";
import { backspin, throwCarry } from "./throwCarry";
import { withTouches } from "./touches";
import type { Span } from "./waiting";
import { fillWaits, wipeForehead } from "./waiting";
import { weariness } from "./weariness";

/** Seconds before a throw comes in between which whoever it is for turns to it. */
const SQUARES = { first: 0.75, latest: 0.3 };
/** Radians: how far round to the next base someone already stands as the ball comes. */
const HALF_OPEN = 0.7;
/** A throw on from a base turns by whole steps, so that a few versions of it serve every game. */
const TURN_STEP = Math.PI / 12;
export const squaredBetween = (source: number, onward: number): { yaw: number; turn: number } => {
  const between = turnBy(0, onward - source, 1);
  const open = Math.sign(between) * Math.min(HALF_OPEN, Math.abs(between));
  const turn = Math.round((between - open) / TURN_STEP) * TURN_STEP;
  return { yaw: source + between - turn, turn };
};

interface Throw {
  from: ActorRole;
  to: ActorRole;
  release: number;
  arrive: number;
  /** Null when the thrower is already in a motion that releases it then, as on a pivot. */
  throwMotion?: MotionName | null;
  /** Null when the receiver is already playing the motion that catches it. */
  catchMotion?: MotionName | null;
  /** An open stance lets the receiver catch and tag without moving the feet. */
  catchYaw?: number;
  /** The thrower steps clear of somebody standing on the throwing side. */
  clear?: boolean;
  /** There is time to stop and turn before the throw begins. */
  unhurried?: boolean;
  /** Whoever it is for may still be on the way: the turn to the ball waits until they are there. */
  stillComing?: boolean;
  /** Where the receiver throws it next, in the same motion. */
  onward?: GroundPoint;
  /** What each of them does afterwards. */
  then?: MotionName;
  /** Another ball than the one the game is played with. */
  ball?: BallDraft;
  /** The way from hand to glove, when it isn't straight through the air. */
  path?: (from: Vec3, to: Vec3) => BallSegment[];
  /** Where the ball meets the glove, and where the pocket is then, if it doesn't come to lie in it. */
  into?: { pocket: Vec3; ball: Vec3 };
  /** A deflection touches the pocket without giving the receiver possession. */
  secured?: boolean;
  /** How loud the catch is. */
  gain?: number;
}

/** Seconds before release that the ball leaves the glove. */
const TRANSFER = 0.8;
/** Time to face the receiver, plant and make the delivery after gathering the ball. */
export const THROW_SET = 0.6;
/** Lobbed back by a catcher who stays down for it, and afterwards. */
const FROM_DOWN_THERE = new Set<MotionName>(["catcher_toss_knee", "catcher_toss_crouch"]);
/** By this long before the release the hands have long parted. */
const LET_GO = 0.2;
/** Seconds after the touch at which a dropped ball is out of the glove again. */
const JUMPS_OUT = 0.02;

/** What a ball strikes that is heard by itself, so not as a landing too. */
const HAS_ITS_OWN: ReadonlySet<SoundId> = new Set(["backstop", "screen", "pole", "pole_bright", "pole_screen"]); // prettier-ignore
/** The sounds of a bat that meets the ball. */
const CRACKS: ReadonlySet<SoundId> = new Set(["bat_solid", "bat_weak", "bat_foul", "bat_bunt"]);

/** Everything one script needs while it is being written. */
export type MovementSource =
  | ActorTrack["movement"]
  | ((measurements?: PlayerCustomization["physical"]) => ActorTrack["movement"]);

export class ScriptDraft {
  readonly actors = new Map<ActorRole, ActorDraft>();
  private readonly gameBall = new BallDraft();
  private readonly spares: BallDraft[] = [];
  /** Who scored the run that won the game on a hit. */
  wonBy: ActorRole | null = null;
  readonly cues: Cue[] = [];
  readonly shots: Shot[] = [];
  revealAt = 0;
  thrownAt: number | undefined;
  significance = 0;
  /** Somebody watches from the stands, and can see any part of the ballpark at any time. */
  fromStands = false;
  /** When a home run hitter touches the plate; the greeting starts here. Zero otherwise. */
  plateAt = 0;
  highlight: readonly [number, number] = [0, 0];
  hit: BattedDirection | null = null;
  /** What the grounds crew is doing meanwhile. */
  fieldwork: Fieldwork | undefined;
  private readonly throws: ThrowSpan[] = [];
  /** The umpire's call that the picture stays for and until when; `beaten` is the runner's arrival. */
  call: { by: ActorRole; bag: 0 | 1 | 2 | 3; beaten: number; t: number; until: number } | null =
    null;
  /** When nothing is at stake and people may fidget. */
  readonly quiet: Span[] = [];
  /** While the plate umpire brushes home plate. */
  brushed?: PlayScript["brushed"];

  constructor(
    readonly state: State,
    private readonly saved?: SavedPlayerLooks,
    private readonly movement?: MovementSource,
  ) {}

  add(options: ActorOptions): ActorDraft {
    const actor = new ActorDraft(this.masked(options), physiqueOf(this.state, options, this.saved));
    if (this.movement && options.playerId && options.team !== null) {
      const fit = this.state.playerOverrides?.[options.team]?.[options.playerId]?.physical;
      actor.track.movement =
        typeof this.movement === "function" ? this.movement(fit) : this.movement;
    }
    this.actors.set(options.role, actor);
    return actor;
  }

  /** A catcher or a plate umpire with a mask of his own. Nobody picks an umpire's. */
  private masked(options: ActorOptions): ActorOptions {
    const { team, playerId, equipment } = options;
    if (equipment.head !== "mask" || !playerId) return options;
    const look = team === null ? undefined : this.saved?.[this.state.teams[team]]?.[playerId];
    if (catcherMaskOf(playerId, look) === "classic") return options;
    return { ...options, equipment: { ...equipment, head: "hockey" } };
  }

  get(role: ActorRole): ActorDraft {
    const actor = this.actors.get(role);
    if (!actor) throw new Error(`No ${role} on the field`);
    return actor;
  }

  cue(cue: Cue): void {
    this.cues.push(cue);
  }

  sound(t: number, sound: SoundId, at: Vec3, gain = 0.8): void {
    this.cue({ t, kind: "sound", sound, at, gain });
  }

  shot(shot: Shot): void {
    this.shots.push(shot);
  }

  /** The ball the game is played with. */
  get ball(): BallSegment[] {
    return this.gameBall.segments;
  }

  /** One more ball, for people warming up. It is gone once its last segment is over. */
  spareBall(): BallDraft {
    const ball = new BallDraft();
    this.spares.push(ball);
    return ball;
  }

  /** Remembers a throw that is already on its way, so that it goes over whoever stands in it. */
  threw(span: ThrowSpan): void {
    this.throws.push(span);
  }

  hold(t0: number, by: ActorRole, hand: HandKind): void {
    this.gameBall.hold(t0, by, hand);
  }

  /** The ball jumps out of a glove that has only begun to shut. */
  drop(t: number, by: ActorRole): void {
    const { track } = this.get(by);
    track.ballInGlove = [...(track.ballInGlove ?? []), [t, t + JUMPS_OUT]];
  }

  /**
   * A ball jumps out of the glove of this actor from `t` to `until`, and pushes the pocket along.
   * The glove is open `toward` where the ball came from.
   */
  letsGo(drop: Drop, { from, to }: { from: Vec3; to: Vec3 }): void {
    const { by, t, until } = drop;
    const actor = this.get(by);
    const { reaches } = actor.track;
    if (!reaches.some((one) => one.hand === "glove" && one.t === t && one.target))
      actor.reach("glove", t, from, 0.25);
    actor.reach("glove", until, to, 0.25);
    this.drops.push(drop);
  }

  /** Gloves that a ball jumps out of. */
  private readonly drops: Drop[] = [];

  /** The ball goes from the glove to the throwing hand while the two are together. */
  passToHand(
    by: ActorRole,
    release: number,
    {
      earliest = release - TRANSFER,
      ball = this.gameBall,
      grip,
    }: { earliest?: number; ball?: BallDraft; grip?: PitchGrip } = {},
  ): void {
    const last = ball.segments[ball.segments.length - 1];
    const has = last?.kind === "held" && last.by === by;
    const from = Math.max(0, earliest, has ? last.t0 : 0);
    if (has && last.hand === "throwing") return ball.hold(from, by, "throwing", grip);
    const until = Math.max(from, release - LET_GO);
    // The renderer blends both hands over HAND_CHANGE. Centre that
    // interval on the exchange, while the ball is still in the pocket.
    const meet = this.get(by).handsMeet(from, until);
    ball.hold(Math.max(from, meet - HAND_CHANGE / 2), by, "throwing", grip);
  }

  fly(...segments: BallSegment[]): void {
    this.gameBall.fly(...segments);
  }

  dead(t0: number, at: Vec3): void {
    this.gameBall.dead(t0, at);
  }

  /** One player throws and another catches: motions, ball, glove and sound all meet. */
  throwTo({
    from,
    to,
    release,
    arrive,
    throwMotion = "field_throw",
    catchMotion = "field_catch_high",
    catchYaw,
    clear,
    onward,
    unhurried,
    stillComing = false,
    then = "stand",
    ball = this.gameBall,
    path = (hand, glove) => [
      {
        ...flight(release, arrive, hand, glove, throwCarry(hand, glove, arrive - release)),
        spin: backspin(hand, glove, arrive - release),
      },
    ],
    secured = true,
    into,
    gain = secured ? 0.7 : 0.35,
  }: Throw): Vec3 {
    const thrower = this.get(from);
    const catcher = this.get(to);
    const pocket = this.receive({
      to,
      from,
      arrive,
      catchMotion,
      catchYaw,
      onward,
      then,
      stillComing,
      reaches: into?.pocket,
    });
    const target = into?.ball ?? pocket;
    if (throwMotion && FROM_DOWN_THERE.has(throwMotion)) {
      thrower.sync({
        motion: throwMotion,
        marker: "release",
        at: release,
        then: "catcher_crouch",
      });
    } else if (throwMotion) {
      thrower.upBy(release - (getMotionInfo(throwMotion).markers.release ?? 0));
      const start = Math.max(0, release - (unhurried ? 1.3 : THROW_SET));
      thrower.halt(start);
      thrower.face(
        start,
        yawToward(thrower.where(start).at, catcher.where(arrive).at),
        unhurried ? 0.7 : 0.3,
      );
      thrower.sync({ motion: throwMotion, marker: "release", at: release, then, clear });
    }
    this.passToHand(from, release, { ball });
    ball.fly(...path(thrower.hand("throwing", release), target));
    if (ball === this.gameBall) this.threw({ from, to, t0: release, t1: arrive });
    if (secured) ball.hold(arrive, to, "glove");
    else this.drop(arrive, to);
    this.sound(arrive, "glove_catch", target, gain);
    return target;
  }

  private receive({
    to,
    from,
    arrive,
    catchMotion,
    catchYaw,
    onward,
    then,
    stillComing,
    reaches,
  }: Required<Pick<Throw, "to" | "from" | "arrive" | "catchMotion" | "then" | "stillComing">> &
    Pick<Throw, "onward" | "catchYaw"> & { reaches?: Vec3 }): Vec3 {
    const catcher = this.get(to);
    const source = this.get(from).where(arrive).at;
    if (!catchMotion) {
      const point = catcher.hand("glove", arrive);
      return point;
    }
    const here = catcher.where(arrive);
    const { yaw, turn } = onward
      ? squaredBetween(yawToward(here.at, source), yawToward(here.at, onward))
      : { yaw: catchYaw ?? yawToward(here.at, source), turn: 0 };
    // Turning would stop someone who is still on the way to the bag.
    const there = stillComing ? Math.min(catcher.arrival, arrive - SQUARES.latest) : 0;
    catcher.face(Math.max(0, arrive - SQUARES.first, there), yaw, 0.25);
    catcher.sync({ motion: catchMotion, marker: "catch", at: arrive, then, turn });
    const point = reaches ?? catcher.markerPoint(catchMotion, "catch", { at: here.at, yaw });
    catcher.reach("glove", arrive, point);
    return point;
  }

  /** Every bounce of a ball that was hit, but not where what it struck is heard already. */
  private landings(): Cue[] {
    const heard = this.cues.flatMap((cue) => (cue.kind === "sound" ? [cue] : []));
    const crack = heard.find(({ sound }) => CRACKS.has(sound));
    if (!crack) return [];
    const others = heard.filter(({ sound }) => HAS_ITS_OWN.has(sound));
    return ballLands(this.ball, crack.t).filter(
      ({ t }) => !others.some((other) => Math.abs(other.t - t) < 0.1),
    );
  }

  finish(event: PlayEvent, duration: number): PlayScript {
    for (const ball of [this.ball, ...this.spares.map(({ segments }) => segments)]) {
      openGloves(this.actors, ball);
      comesDown(this.actors, ball, this.cues);
    }
    openTo(this.actors, this.drops);
    offTheGlove(this.actors, this.ball, this.drops);
    knockBack(this.actors, this.ball);
    const waited = [...this.actors.values()].map((actor) =>
      actor.finished(
        fillWaits(actor.track, {
          quiet: this.quiet,
          seed: `${event.seq}`,
          duration,
          shots: this.shots,
          worn: weariness(event.before),
        }),
      ),
    );
    const { actors, ball, spareBalls } = handleBall(wipeForehead(waited), {
      ball: this.ball,
      spareBalls: this.spares.map(({ segments }) => segments),
    });
    const flown = overHeads(ball, actors, this.throws);
    const inNet = stoppedByNet(flown, event.kind === "pitch" && event.outcome === "foul");
    const onPole = onFoulPole(flown);
    if (onPole) this.cues.push(...ballHitsPole(onPole));
    return {
      event,
      duration,
      revealAt: this.revealAt,
      thrownAt: this.thrownAt,
      significance: this.significance,
      highlight: this.highlight,
      actors,
      ball: inNet ? pocketed(flown, inNet) : flown,
      inNet,
      onPole,
      spareBalls,
      cues: withTouches([...this.cues, ...this.landings()], {
        event,
        balls: [this.ball, ...this.spares.map(({ segments }) => segments)],
      }).sort((a, b) => a.t - b.t),
      shots: [...this.shots].sort((a, b) => a.t - b.t),
      hit: this.hit,
      fieldwork: this.fieldwork,
      ...(this.brushed && { brushed: this.brushed }),
    };
  }
}
