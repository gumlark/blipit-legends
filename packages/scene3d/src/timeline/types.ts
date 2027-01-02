import type { GroundPoint, Vec3 } from "../field/geometry";
import type { CarryKey } from "../motion/carry";
import type { DiveGrip } from "../motion/diveGlove";
import type { ForcedThrow } from "../motion/forcedThrow";
import type { Physique } from "../motion/physique";
import type { Lean, Opening } from "../motion/reach";
import type { GloveKind } from "../motion/skeleton";
import type { BodyPose, MotionName, MotionParams, Quat } from "../motion/types";

/**
 * A play script is the single timeline that every presentation system reads: actors, ball,
 * cameras, sound, booth and scorebug. It is built once, purely, from a typed play event, and
 * only ever sampled afterwards — so pause, seek, skip and replay cannot desynchronize it.
 */

/** Fielding role, umpire, batter, or a runner keyed by the base they started from. */
export type ActorRole =
  | "P"
  | "C"
  | "1B"
  | "2B"
  | "3B"
  | "SS"
  | "LF"
  | "CF"
  | "RF"
  | "batter"
  | "on_deck"
  | "runner_1"
  | "runner_2"
  | "runner_3"
  | "relief"
  /** Players leaving the field: batters and runners put out, runners who scored, a side retired. */
  | `exit_${number}`
  /** Teammates in the dugout, present only while a camera is on them. */
  | `bench_${number}`
  /** Relievers and catchers in the bullpens, present while somebody may see them. */
  | `pen_${number}`
  /** Teammates who come out of the dugout to celebrate. */
  | `mate_${number}`
  /** Base coaches of the side at bat. */
  | "coach_first"
  | "coach_third"
  /** On the way in after the last out, when the other side's coaches come out. */
  | "coach_off_first"
  | "coach_off_third"
  | "ump_plate"
  | "ump_first"
  | "ump_second"
  | "ump_third"
  /** The grounds crew, who belong to neither side. */
  | `crew_${number}`;

export interface PathKey {
  t: number;
  at: GroundPoint;
  /** Facing; defaults to the direction of travel. */
  yaw?: number;
}

export interface ActorSegment {
  t0: number;
  t1: number;
  motion: MotionName;
  /** A head-first return to a base may need a shorter fall or a quicker recovery. */
  returnDive?: { fall: number; rise: number };
  /** Keep the arm placement used when fitting an archived batter's return. */
  keepReturnArm?: boolean;
  /** Finish a dive at the recorded stand. The catch keeps its original local time. */
  recovery?: { after: number; rate: number };
  /** Motion-local time at `t0`. */
  offset: number;
  /** Seconds of the motion in each second of the script: 1 unless told otherwise. */
  rate?: number;
  params: MotionParams;
  /** Where the eyes stay, for someone running after a ball or waiting for its catch. */
  watch?: readonly [x: number, z: number];
}

/** Pulls a hand to a world-space point around `t`, so catches and tags truly touch. */
export interface ReachConstraint {
  t: number;
  hand: "glove" | "throwing";
  /** Null for a gesture that touches nothing, and for a glove that only opens. */
  target: Vec3 | null;
  /** Seconds of ease on either side. */
  ease: number;
  /** How the hand turns meanwhile, for a glove that opens to the ball. */
  opens?: Opening;
  /** A secure diving catch carries the forearm turn into the landing. */
  diveGrip?: DiveGrip;
  /** How the arm swings through `target`, for a hand that lets go of a pitch and doesn't stop there. */
  carries?: readonly CarryKey[];
  /** What the body does meanwhile so that the arm is long enough. */
  leans?: Lean;
  /** How the hand is turned as it lets go, from how its movement has it, in the hand's own frame. */
  turned?: Quat;
  /** A greeting whose arm movement goes with it, for somebody who is walking meanwhile. */
  like?: "high_five" | "handshake" | "mask_off" | "mask_on" | "helmet_on" | "cap_on";
}

/** A mask or a hat somewhere: its middle, its turn, and how each point of a crown has given way. */
export interface Lying {
  at: Vec3;
  turn: Quat;
  crown?: readonly number[];
}

/** What becomes of a mask or a hat that somebody takes off. Nothing in it means that it stays on. */
export interface Headgear {
  /** Where it lies as the script begins. Without this it is on the head then. */
  lies?: Lying;
  /** When the throwing hand takes it, off the head or from the ground. */
  taken?: number;
  /** When that hand lets go of it, and where to, or when it falls off by itself. */
  thrown?: { t: number; toward?: readonly [x: number, z: number] };
  /** When it is back on the head. */
  on?: number;
  /** An umpire takes it off with his other hand and keeps it there: the right one signals. */
  hand?: "glove";
}

/** A glove that sets off at `speed`, metres a second along each axis of the park, at `t`. */
export interface Knock {
  t: number;
  speed: Vec3;
  /** When the glove has to be somewhere else, for a tag or to give the ball away. */
  until: number;
}

/** Somebody whom a collision took off his feet at `t`, and who is up again at `until`. */
export interface KnockedDown {
  t: number;
  until: number;
  /** Metres a second over the ground: what the blow changed, and how fast he was before it. */
  push: readonly [x: number, z: number];
  velocity: readonly [x: number, z: number];
  /** In the player's frame at impact. Plain poses travel with the script from the 3D planner. */
  frames?: readonly BodyPose[];
}

export interface ActorTrack {
  /** Practice uses a fixed-size physical bat for the whole round. */
  drill?: boolean;
  movement?: import("./stance").Movement;
  role: ActorRole;
  team: 0 | 1 | null;
  playerId: string | null;
  /** Size and build, the same for a player all game. */
  physique: Physique;
  throws: "L" | "R";
  path: PathKey[];
  segments: ActorSegment[];
  reaches: ReachConstraint[];
  /** Times of low releases before the fielder regained their feet. */
  kneeThrows?: number[];
  /** Seconds at which a pitcher runs through first with the ball. */
  firstBaseTouch?: number;
  /**
   * A pitch that comes out of forces, let go at `t`: body, arm and ball follow it around then. The
   * ball leaves from `at`, which is off a little where the engine doesn't know how tall somebody is.
   */
  forced?: { t: number; thrown: ForcedThrow; at?: Vec3; pace?: number; bow?: number };
  /** Zero-based bag and time of the final standing step, in script seconds. */
  standingPlant?: { bag: 1 | 2; at: number };
  /** Observed positions after the glove loses a sliding catch. */
  spills?: { t: number; at: Vec3 }[][];
  /** Balls that hit the glove hard enough to be seen in the arm. */
  knocks?: readonly Knock[];
  /** When a ball is in the throwing hand, whose fingers close on it. */
  ballInHand?: readonly (readonly [from: number, to: number, grip?: PitchGrip])[];
  /** When a ball is in the glove, which shuts around it. One that jumps out leaves it half shut. */
  ballInGlove?: readonly (readonly [from: number, to: number])[];
  knockedDown?: readonly KnockedDown[];
  /** For somebody whose mask, helmet or cap comes off, or is still off. */
  headgear?: Headgear;
  equipment: {
    glove: "none" | GloveKind;
    /** A `hockey` mask is a catcher's that covers his whole head, all in one piece. */
    head: "cap" | "helmet" | "mask" | "hockey";
    /** Which ear a batting helmet covers: the one toward the pitcher. */
    earFlap?: "l" | "r";
    /** What somebody of the grounds crew works with, a coach's bucket, or an umpire's brush. */
    tool?: "mat" | "hose" | "cart" | "stencil" | "bucket" | "brush";
    /** Bat is in hand until this time; undefined = never holds one. */
    batUntil?: number;
  };
  /** Actor is on camera only within this window. */
  visible: readonly [from: number, to: number];
}

/** How the fingers of the throwing hand lie on the ball and its seams. Without one, a fastball's. */
export type PitchGrip =
  | "fastball"
  | "sinker"
  | "cutter"
  | "slider"
  | "curveball"
  | "changeup"
  | "splitter";

export type BallSegment = {
  /** How the ball is turned as this begins, as a quaternion; missing where it goes on from before. */
  turned?: readonly [x: number, y: number, z: number, w: number];
  /** How dirty it is as this begins, 0 to 1; missing where it goes on from before. A new ball is 0. */
  soil?: number;
  /** How worn, in the same way; as dirty if only that is given. */
  wear?: number;
} & (
  | {
      t0: number;
      t1: number;
      kind: "held";
      by: ActorRole;
      hand: "glove" | "throwing";
      grip?: PitchGrip;
    }
  /** Constant-acceleration flight; `accel` includes gravity plus pitch break. */
  | {
      t0: number;
      t1: number;
      kind: "flight";
      from: Vec3;
      to: Vec3;
      accel: Vec3;
      /** True for another sample on this arc, false for a hop or wall deflection.
       * Absent on an independent flight, such as a pitch, throw or hit. */
      continuation?: boolean;
      /** Recorded angular velocity about world axes, rad/s. */ spin?: Vec3;
    }
  | { t0: number; t1: number; kind: "roll"; from: Vec3; to: Vec3 }
  | { t0: number; t1: number; kind: "dead"; at: Vec3 }
);

/** Where a batted ball strikes a foul pole: the round steel, or the screen on its fair side. */
export interface FoulPoleTouch {
  t: number;
  at: Vec3;
  /** Metres a second, straight into it. */
  speed: number;
  part: "steel" | "screen";
}

/** A ball in the net behind the plate, at a moment of the script. */
export interface BigNetTouch {
  t: number;
  at: Vec3;
  /** Out of the net, away from the field. */
  way: Vec3;
  /** Metres a second, straight into it. */
  speed: number;
  /** How it came, for a ball that nobody touches any more. The net then decides how it falls. */
  velocity?: Vec3;
  /** When a player is handed the next ball, and this one is left where it lies. */
  until?: number;
  /** Radians a second about each axis that it came with. */
  spin?: Vec3;
  /** Where the ball is, seconds after the touch, as soon as whoever draws the net worked it out. */
  falls?: ((since: number) => Vec3) | undefined;
  /** Seconds after the touch up to which that is worked out so far. Without end once all of it is. */
  known?: (() => number) | undefined;
  /** How it has turned since then, and radians a second about each axis. */
  turns?: ((since: number) => { turn: Quat; spin: Vec3 }) | undefined;
}

export type SoundId =
  | "bat_solid"
  | "bat_weak"
  | "bat_foul"
  | "bat_bunt"
  | "bat_miss"
  | "glove_pop"
  | "glove_catch"
  | "backstop"
  | "mask"
  | "helmet"
  | "body"
  | "chest"
  | "shin"
  | "screen"
  | "net"
  | "wall"
  | "pole"
  | "pole_bright"
  | "pole_screen"
  | "grass"
  | "dirt"
  | "seats"
  | "bucket_knock"
  | "basket_knock"
  | "ball_knock"
  | "slide"
  | "plate_brush"
  | "run_steps"
  | "bat_drop"
  | "pitch_effort"
  | "pitch_hiss";

export type UmpireCall = "ball" | "strike" | "strikeout" | "foul" | "out" | "safe" | "play_ball";

/** What fielders shout to each other: claiming a ball, leaving it, a base to throw to, a steal. */
export type PlayerCall = "mine" | "yours" | "one" | "going";

export type CrowdReaction =
  | "murmur"
  | "anticipate"
  | "cheer"
  | "roar"
  | "applause"
  | "groan"
  | "gasp"
  | "boo"
  | "stretch";

export type OrganPiece =
  | "at_bat"
  | "charge"
  | "clap"
  | "tension"
  | "strikeout"
  | "run"
  | "homerun"
  | "half_inning"
  | "pregame"
  | "stretch"
  | "victory"
  | "postgame"
  | "pitching_change";

/** What the booth is being invited to talk about; the booth decides whether to. */
export type BoothBeat =
  | "welcome"
  /** The introductions before the first pitch. */
  | "starters"
  | "lineup_away"
  | "lineup_home"
  | "matchup"
  | "between_pitches"
  | "windup"
  | "contact"
  /** The ball is caught, and a runner is still on his way. */
  | "caught"
  /** A runner is out on a ball on the ground, and the play goes on. */
  | "first_out"
  /** The second out of a double play is made. */
  | "second_out"
  | "result"
  | "aftermath"
  /** A close pitch is about to be shown again: what did it look like? */
  | "breakdown"
  /** The replay has stopped with the ball at the zone: what was it? */
  | "verdict"
  | "substitution"
  | "decision"
  | "half_break"
  | "stretch"
  | "final";

/** What the home bench shouts: "Good eye!", "Let's go, right here!", "Two hands!" and so on. */
export type BenchLine = "eye" | "go" | "battle" | "runner" | "stay" | "hands";

/**
 * How two things met, worked out from the play itself. The same play always has the same one, so a
 * replay sounds like the first time. Metres and seconds.
 */
export interface Touch {
  /** Speed straight into what it hits. */
  speed: number;
  /** Speed along it at the spot where they touch, with the ball's own spin: a square hit has none. */
  slip: number;
  /** From the liveliest spot of a bat: toward the tip, or below zero toward the hands. */
  off?: number;
  /** How fast the ball leaves a bat. */
  out?: number;
}

export type Cue = { t: number } &
  /** `seconds` is how long a sound goes on that lasts as long as what makes it. */
  (| { kind: "sound"; sound: SoundId; at: Vec3; gain: number; seconds?: number; touch?: Touch }
    | { kind: "umpire"; call: UmpireCall }
    | { kind: "player"; call: PlayerCall; by: ActorRole; at: Vec3 }
    | { kind: "bench"; line: BenchLine }
    | { kind: "crowd"; reaction: CrowdReaction; intensity: number; favors: 0 | 1 | null }
    | { kind: "organ"; piece: OrganPiece; maxDuration: number }
    | { kind: "booth"; beat: BoothBeat }
    /** The outcome is now public: scorebug, log and stats may show `event.after`. */
    | { kind: "reveal" }
  );

export type ShotKind =
  | "center_field"
  /** Close on the plate from the outfield, for a pitch and the strike zone. */
  | "plate_zone"
  | "behind_plate"
  | "behind_pitcher"
  | "batter_close"
  | "pitcher_close"
  | "infield_action"
  | "outfield_track"
  | "runner"
  | "wide"
  | "dugout"
  | "crowd"
  | "overview"
  | "outfield_high"
  | "infield_high"
  | "first_base_side"
  | "third_base_side"
  | "pitcher_profile"
  | "player_close"
  /** Head and shoulders, for how someone feels about what just happened. */
  | "face_close"
  | "scoreboard"
  | "skyline"
  | "mound_visit"
  /** From the back wall of the bullpen near `focus`: the mounds, the gate and the field behind. */
  | "bullpen"
  /** Low, from the infield side of `focus`: people celebrating, or `subject` among them. */
  | "gathering"
  | "greeting"
  /** Pitcher and the runner on first in one picture. */
  | "holding_runner"
  /** Pairs playing catch around `focus`, along their throws from beside the dugout near them. */
  | "throwing_line"
  /** The catcher's fingers from the outfield, past the pitcher. */
  | "signs";

/** How much of a person fills the picture: head to toe, from the waist up, or the face. */
export type FigureSize = "full" | "waist" | "face";

export interface Shot {
  t: number;
  kind: ShotKind;
  /** Role the camera follows, or the ball. */
  subject: ActorRole | "ball" | null;
  /** Follow the return throw from high home with the runners in the picture. */
  includeRunners?: boolean;
  /** Spot the shot is framed around when nothing is followed, or there is no room for more. */
  focus?: GroundPoint;
  /** For pictures of one person; each kind has its usual size. `infield_action` has `full` only. */
  size?: FigureSize;
  /** Starts wider than `size` and closes in gently. On the pitching shot, starts on the infield. */
  opens?: boolean;
  /** Metres from the middle of the plate that a replayed pitch crosses it, toward first base. */
  pitchX?: number;
}

/**
 * Glove work beyond the routine: a dive, a leap, a long run, a long throw from the backhand side,
 * a double play, a liner snagged in the infield.
 */
export type GreatPlay = "dive" | "stop" | "leap" | "run" | "hole" | "turn" | "snag";

export interface BattedDirection {
  toward: "left" | "left_center" | "center" | "right_center" | "right";
  fielder: ActorRole | null;
  /** An outfielder has a long way to go for it, whether it is caught or not. */
  chased?: boolean;
  /** How the out was made, if it took something special. Known only once the play is over. */
  great?: GreatPlay | null;
}

/** What drawing a play has to know about it. The game's own events say more. */
export type PlayFacts = { seq: number; battingTeam: 0 | 1 } & (
  | { kind: "pitch" | "steal" | "pickoff" | "defensive_shift" | "session" }
  | { kind: "pitching_change" | "pinch_hitter" | "pinch_runner"; outId: string }
);

/**
 * What the grounds crew is doing: getting the infield ready before the game, or dragging it in a
 * break. A stretch leaves time to go farther round. `since` is when they set off, in the script's
 * time, and may be long before it; `half` is the one they are getting the field ready for.
 */
export interface Fieldwork {
  kind: "setup" | "drag" | "stretch";
  since: number;
  half: number;
}

export interface PlayScript<Event extends PlayFacts = PlayFacts> {
  event: Event;
  /** Seconds at natural speed. */
  duration: number;
  /** First moment the outcome may be known. */
  revealAt: number;
  /** When the pitch gets to the plate, or would have on an intentional walk. Missing without one. */
  thrownAt?: number;
  /** 0 routine … 1 unforgettable. Drives replay, cinematics and booth energy. */
  significance: number;
  /** Portion worth replaying. */
  highlight: readonly [from: number, to: number];
  actors: ActorTrack[];
  ball: BallSegment[];
  /** Where the ball flew into the net behind the plate, which gives way there. */
  inNet?: BigNetTouch | null;
  /** Where the ball struck a foul pole. */
  onPole?: FoulPoleTouch | null;
  /** Balls people warm up with, on the field and in the bullpens. Each is in the picture only while it has a segment. */
  spareBalls: BallSegment[][];
  cues: Cue[];
  shots: Shot[];
  /** Where a batted ball goes; null when nothing was put in play. */
  hit: BattedDirection | null;
  fieldwork?: Fieldwork;
  /** When the plate umpire sweeps home plate clean, seconds into the play. */
  brushed?: { from: number; until: number };
  /** From a seat: somebody is not where the last play left them, so time has passed in between. */
  skips?: boolean;
  /** Only before the first pitch: what is up on the screen from when on. */
  boards?: readonly PregameMoment[];
  /**
   * Only before the first pitch: scripts shown one after another, each from `from` seconds into
   * this one and on a clock of its own. Cues, shots and boards of the whole are in this script;
   * its people and balls are those of the last act.
   */
  acts?: readonly { from: number; script: PlayScript<Event> }[];
}

/**
 * The matchup with its starting pitchers, a batting order, or who calls balls and strikes. `page` is
 * the three hitters whose turn it is.
 */
export type PregameBoard =
  | { kind: "title" }
  | { kind: "lineup"; team: 0 | 1; page: number }
  | { kind: "umpire" };

export interface PregameMoment {
  t: number;
  board: PregameBoard | null;
}

/** How much of the ceremony between and around plays is kept. */
export type Pacing = "realistic" | "brisk" | "fast" | "instant";
