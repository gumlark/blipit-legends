import type { ParkLayout } from "./park";
import type { Bag, FieldSpot, PlayerId, Side, TeamSheet } from "./people";
import type {
  FieldIntent,
  GroundSpot,
  ManagerSettings,
  Order,
  PitchKind,
  PitchOrder,
  PlateSpot,
  Question,
  RunIntent,
  Strategy,
  SwingAnswer,
  ThrowTo,
} from "./seats";

export interface Rules {
  innings: number;
  /** Start extra half-innings with a runner on second. */
  extraInningRunner: boolean;
  /** Enabled for new games. Missing in earlier saves, which retain their original play. */
  pickoffs?: boolean;
}

export interface Umpire {
  id: string;
  name: string;
  /** Wrong calls in every 1,000 pitches the batter takes. */
  missRate: number;
  /** Which way the mistakes lean. */
  zone: "tight" | "average" | "wide";
}

/** Normal restitution and sliding friction. Both coefficients are dimensionless. */
export interface BallSurface {
  restitution: number;
  friction: number;
  /** Ground only. Reference speed ratio for a 30-degree impact without spin. */
  pace?: number;
}

/** Optional park dimensions and materials. No park is inferred from a team or seed. */
export interface Ballpark {
  /** The top dressing between the dirt and the warning track. */
  turf?: "grass" | "synthetic";
  ground?: BallSurface;
  dirt?: BallSurface;
  wall?: BallSurface;
  /** Metres of skinned track inside the wall. */
  warningTrackWidth?: number;
  /** Fair wall samples, ordered from -45 to +45 degrees. Distances and heights in metres. */
  fence?: readonly (readonly [spray: number, distance: number, height: number])[];
  /** What else is built around the field. Each part that is left out is as in the usual park. */
  layout?: Partial<ParkLayout>;
}

export interface Weather {
  /** Ballpark direction toward unobscured sunlight. Omitted at night or for old games. */
  sun?: Triple;
  /** Optional physics-only park inputs. The standard setup leaves them absent. */
  park?: Ballpark;
  /** Metres a second, blowing toward: x to the first-base side, z negative to center field. */
  /** Surface water, from dry (0) to saturated (1). Absent on existing saves. */
  wetness?: number;
  wind: GroundSpot;
  celsius: number;
}

/** Fixed at the first pitch and never changed. */
export interface Setup {
  gameId: string;
  seed: number;
  /** Practice starts a fresh game for each delivery, but keeps one outing per pitcher.
   * In a regular game the game seed defines the outing. */
  pitcherFormSeed?: number;
  teams: readonly [TeamSheet, TeamSheet];
  rules: Rules;
  /** Absent means an average umpire. */
  umpires?: { plate: Umpire; first: Umpire; second: Umpire; third: Umpire };
  /** Absent means a mild day with no wind. */
  weather?: Weather;
  /** Keep where everyone was during each play, for a picture. Off for skipped games. */
  tracks: boolean;
}

export interface OnBase {
  id: PlayerId;
  /** The pitcher charged if this runner scores. */
  pitcher: PlayerId;
  /** False for a runner who reached on an error or started the inning on second. */
  earned: boolean;
}

export interface TeamNow {
  batting: PlayerId[];
  /** Index in `batting` of the batter who is up, or up next. */
  up: number;
  fielders: Record<FieldSpot, PlayerId>;
  bench: PlayerId[];
  bullpen: PlayerId[];
  /** Out of the game for good. */
  used: PlayerId[];
  pitches: number;
  /** Deliveries by this pitcher since taking the field. Older saves start counting on resume. */
  thisHalf?: number;
  /** Opponents who completed a turn against this arm with a pitch, twice at most per hitter. */
  facedOnPitches?: PlayerId[];
  battersFaced: number;
  /** This pitcher retired the side and hasn't returned for another batter. Absent on old saves. */
  finishedHalf?: boolean;
  /** Runs charged to the pitcher who is in now. */
  allowed: number;
  /** Times each batter has come up, which is what tires a hitter during a game. */
  turns: Record<PlayerId, number>;
  strategy: Strategy;
  shift: boolean;
  settings: ManagerSettings;
}

/** Everything the next pitch depends on, and nothing else. */
export interface Situation {
  inning: number;
  batting: Side;
  outs: number;
  balls: number;
  strikes: number;
  score: [number, number];
  bases: [OnBase | null, OnBase | null, OnBase | null];
  teams: [TeamNow, TeamNow];
  /** Counts up with every pitch; part of the key for every random draw. */
  pitchNo: number;
  /** Disengagements in this plate appearance since the last advance. */
  disengagements?: number;
  /**
   * The pitches this batter has seen from this pitcher, first one first. A new batter or a new
   * pitcher in the middle of a count starts over, so it can be shorter than the count.
   */
  thrown: SeenPitch[];
  /** Order for the next pitch only, but a bunt stays on until two strikes. */
  order: PitchOrder;
  /** How this one batter should hit, when a pinch hitter was sent up with a style. */
  style: Strategy | null;
  /** Runner told to go on the next pitch, and again after a foul. */
  going: PlayerId | null;
  /** Manager questions already answered for this batter, by side and group. */
  asked: string[];
  /** Outs the fielders gave away this half inning; runs after a third one are not earned. */
  missedOuts: number;
  /** A foul fly by the batter who is up was dropped for an error, so he should be out already. */
  spared: boolean;
}

export interface SeenPitch {
  kind: PitchKind;
  /** Where it truly crossed. */
  spot: PlateSpot;
  call: Call;
}

/**
 * How a pitcher's arm comes round. Everybody's upper arm stays about square to his trunk; the lower
 * he throws from, the less the trunk leans away from the arm, and a submariner leans toward it.
 */
export type ArmForm = "overhand" | "three-quarter" | "sidearm" | "submarine";

/** Pitches that muscles and fingers threw, see `physics/forcedThrow.ts`. */
export type ForcedThrowName = `forces-${ArmForm}-${PitchKind}`;

export interface PitchPlan {
  kind: PitchKind;
  target: PlateSpot;
  /** Throws this one, aimed to the side as `target` says. How high it comes is up to the throw. */
  forced?: ForcedThrowName;
}

/** World axes. x toward first, y up, z toward the catcher. */
export type Triple = [x: number, y: number, z: number];

export interface PitchFlight {
  kind: PitchKind;
  /** Metres a second at release. */
  speed: number;
  /** Seconds from release to the plate. */
  arrives: number;
  /** Where it truly crosses. */
  spot: PlateSpot;
  /** Where the batter thinks it will cross. */
  seen: PlateSpot;
  /** Seconds to contact projected at the first read. Absent on older deliveries. */
  readTime?: number;
  /** A later estimate for fine adjustment after committing to a swing. */
  tracked?: PlateSpot;
  /** Optional physical measurements for the picture. Distances in metres, velocities in m/s. */
  release?: Triple;
  releaseVelocity?: Triple;
  /** Spin vector in radians per second. */
  spin?: Triple;
  /** Ball centre and velocity at the nominal contact plane (z = −0.5 m) at `arrives`. */
  position?: Triple;
  velocity?: Triple;
  /** Ball centre at the centre of home plate, with time in seconds since release. */
  crossing?: Triple;
  crosses?: number;
  /** Set when the throw itself was worked out from muscles and fingers. */
  forced?: ForcedThrowName;
}

/** A bat on its way through the zone: a rigid turn about a point near the knob. */
export interface SwungBat {
  /** Unit axis from knob to tip. */
  direction: Triple;
  /** Fixed point 16.5 mm along the axis from the knob, in metres. */
  pivot: Triple;
  /** Radians per second. */
  angularVelocity: Triple;
}

export interface Launch {
  /** Metres a second off the bat. */
  speed: number;
  /** Degrees above the ground; negative is into it. */
  angle: number;
  /** Degrees from center field; 45 is the first-base line, -45 the third-base line. */
  spray: number;
  /** Measured from the collision, radians per second about x, y, z. Older launches omit it. */
  spin?: Triple;
  /** Ball centre in metres at first contact. */
  origin?: Triple;
  /** Contact time in seconds relative to the flight's nominal arrival. Negative means early. */
  after?: number;
  /** Measured at first touch. A replay can orient the bat without inferring a swing from the result. */
  bat?: SwungBat & {
    /** Point on the wood in metres and its instantaneous velocity in m/s. */
    point: Triple;
    surfaceVelocity: Triple;
    /** Unit normal from the wood toward the ball. */
    normal: Triple;
  };
}

/** How the player went to ground and the first ticks they can throw and run. */
export interface FieldSkid {
  kind: "slide" | "dive";
  knees: number;
  stand: number;
}

/** The last time somebody ran into him, and by how much that has changed his speed, in m/s. */
export interface Pushed {
  since: number;
  tick: number;
  change: number;
  /** The same with its direction over the ground. */
  push: GroundSpot;
}

export interface FielderNow {
  /** Glove offset at the end of the last tag sweep. */
  tag?: { since: number; began?: number; runner: PlayerId; offset: Triple };
  id: PlayerId;
  spot: FieldSpot;
  x: number;
  z: number;
  /** How fast they are moving now, in metres a second. */
  vx: number;
  vz: number;
  /** Metres a second at full speed. */
  speed: number;
  /** How well he starts, stops and turns for his weight, 1 for the average and when left out. */
  quick?: number;
  /** Metres a second on a throw. */
  arm: number;
  /** Tick until which this fielder can't move or play the ball. */
  busyUntil: number;
  /** Metres run in this play. */
  ran: number;
  /** In the middle of a dive or a leap, until that tick. */
  lunge: { how: "dive" | "leap"; until: number; kind?: FieldSkid["kind"] } | null;
  skid?: FieldSkid;
  pushed?: Pushed;
  /** An airborne ball in the closing glove, still to survive landing. */
  pocket?: FlyTouch & {
    landing: number;
    /** Speed the glove must resist at landing, and its available grip, m/s. */
    shock: number;
    grip: number;
  };
}

export interface RunnerNow {
  id: PlayerId;
  /** 0 is the batter's box. */
  from: 0 | 1 | 2 | 3;
  /** Last bag touched. */
  touched: 0 | Bag;
  /** Metres run from home along the bases. */
  along: number;
  /** Metres a second along the bases now; below zero is going back. */
  pace: number;
  /** Metres a second at full speed. */
  speed: number;
  /** How well he starts, stops and turns for his weight, 1 for the average and when left out. */
  quick?: number;
  /** In a committed slide. Absent for runners on their feet and for older saves. */
  sliding?: boolean;
  /** Persistent motion of the lead hand or shoe in a slide, including a scramble back. */
  slide?: {
    kind: "feet" | "head" | "hook";
    bag: Bag;
    way: 1 | -1;
    start: number;
    phase: "enter" | "held" | "over" | "miss" | "return";
    /** Metres beyond the near edge, toward the runner's right, and m/s along the approach. */
    offset: number;
    lateral: number;
    speed: number;
    /** Entry distance, signed aim across the bag, ground drag and braking under load. */
    entry: number;
    aim: number;
    drag: number;
    brace: number;
    /** Fractional field ticks. A miss has no contact until the runner gets back. */
    contact?: number;
    lost?: number;
    retouch?: number;
  };
  /** Metres beside the base path and how fast he goes there, after a step around somebody or a push. */
  aside?: { x: number; z: number; vx: number; vz: number };
  /** Knocked down, until this tick. */
  down?: number;
  pushed?: Pushed;
  /** Tick from which this runner may move. */
  starts: number;
  /** Has to go back and touch `from` after a catch. */
  mustReturn: boolean;
  done: "out" | "scored" | null;
}

/** Where a ball is at one moment, in metres. `tick` counts from the ball's release. */
export type BallPoint = readonly [tick: number, x: number, height: number, z: number];

/**
 * A ball's whole path from one release, so any tick can be read without stepping there. It is a
 * list of points with straight lines between them, so it can bend, bounce and come off a wall.
 */
export interface BallPath {
  startTick: number;
  /** In order of time. The ball stays at the last one. */
  points: readonly BallPoint[];
  /** Physical launches only. Rad/s about world axes from this relative tick until the next sample. */
  spins?: [tick: number, x: number, y: number, z: number][];
  /** Ticks from the release until it touches the ground or a wall: no catch is an out after that. */
  lands: number;
  /** Relative target crossing on a throw, distinct from a short hop or a missed catch. */
  arrives?: number;
  /**
   * Leaves play, and when: over the fence, over it on a bounce, or down in foul ground. A throw or a
   * loose ball that ends up in a dugout or among the seats is "outOfPlay".
   */
  leaves: { tick: number; how: "fence" | "bounce" | "foul" | "outOfPlay" } | null;
  /**
   * What it struck besides the ground, such as a wall, a base or a mask, and when. The ticks count
   * from the start of the path, like those of its points, while `leaves` counts the game's.
   */
  strikes?: { tick: number; id: string; kind: string }[];
  /** It rolls on after the last point. `stepPlay` works out the rest if nobody has it by then. */
  goesOn?: true;
  /** A throw worked out only until just after it arrives, and how it left the hand to do the rest. */
  leftHand?: LeftHand;
}

/** How a throw leaves the hand. The same start gives the same path again. */
export interface LeftHand {
  from: GroundSpot;
  /** Of the ball's underside, in metres. */
  height: number;
  /** Metres a second. */
  velocity: { x: number; y: number; z: number };
  /** Radians a second. */
  spin: { x: number; y: number; z: number };
  /** Which way its target is, one metre long, and how far. */
  dir: GroundSpot;
  far: number;
}

/** A ball and the glove around it at one moment. */
export interface GloveMoment {
  /** Of the game, like the start of a path. */
  tick: number;
  /** The lowest point of the ball, like the points of a path. */
  ball: Triple;
  /** The middle of the palm. */
  palm: Triple;
  /** Which way the open side looks. */
  opens: Triple;
}

/** Field ticks from the pitcher's first move. The throw path starts at release. */
export interface PickoffRace {
  /** Runner's first reaction, in ticks from the pitcher's move. */
  readTick?: number;
  recoveredBy?: FieldSpot;
  releaseTick: number;
  /** When the throw reaches the covering fielder, even on a miss. */
  catchTick: number;
  returnTick: number;
  tagTick: number | null;
  dive: boolean;
  miss: "throw" | "drop" | null;
  path: BallPath;
  tagPoint: Triple | null;
  loose?: BallPath;
  recoveryTick?: number;
}

export interface Pickoff extends PickoffRace {
  /** Arrival at the next base on a live misplay, from the pitcher's move. */
  advanceTick?: number;
  pitcher: PlayerId;
  receiver: PlayerId;
  runner: PlayerId;
  base: 1 | 2 | 3;
  /** Metres off the base before the throw. */
  lead: number;
  /** One-based, including this attempt. */
  attempt: number;
  result: "return" | "out" | "advance" | "excessDisengagement";
}

/** The first glove fixes fair or foul and starts the tag-up window. */
export interface FlyTouch {
  touchTick: number;
  foul: boolean;
  tagged: PlayerId[];
}

export type BallNow =
  | { mode: "batted"; path: BallPath; tip?: FlyTouch }
  | { mode: "loose"; path: BallPath }
  | {
      mode: "thrown";
      path: BallPath;
      to: ThrowTo;
      wild: boolean;
      /** Which side of second the receiver covered at release. Absent in older saves. */
      behindSecond?: boolean;
    }
  | { mode: "held"; by: PlayerId; since: number };

/**
 * How hard a chance was. A mistake on anything but a routine one is no error: the rules ask for
 * ordinary effort only.
 */
export type Effort = "routine" | "running" | "dive" | "leap";

/** Continuous times relative to the start of this play, in engine ticks. */
export interface BagCall {
  runner: PlayerId;
  by: PlayerId;
  bag: Bag;
  kind: "tag" | "force" | "doubledOff";
  contactTick: number;
  arrivalTick?: number;
  tagPoint?: Triple;
  correct: boolean;
  out: boolean;
  screened: boolean;
}

export interface OutMade {
  call?: BagCall;
  id: PlayerId;
  how: "strikeout" | "caught" | "force" | "tag" | "doubledOff" | "infieldFly";
  /** Everyone who handled the ball on the way to the out, last one makes it. */
  credit: PlayerId[];
  /** The bag it was made at, or null for a catch, a tag between bags or a strikeout. */
  at: Bag | null;
  tick: number;
}

export interface SlideTrack {
  runner: PlayerId;
  bag: Bag;
  kind: NonNullable<RunnerNow["slide"]>["kind"];
  start: number;
  way: 1 | -1;
  contact?: number;
  lost?: number;
  retouch?: number;
  /** Tick, X and Z of the leading limb, in centimetres. */
  points: [tick: number, x: number, z: number][];
}

/** Where everyone was, sampled every `every` ticks. Centimetres, so it stays small. */
export interface Track {
  calls?: BagCall[];
  /** Actual lead hand or shoe path. Empty when nobody slid, absent in older recordings. */
  slides?: SlideTrack[];
  every: number;
  /** Tick of the first row. Above 0 when the game was reopened in the middle of the play. */
  from: number;
  who: PlayerId[];
  /** One row per sample: x and z for each of `who`, then the ball's x, height and z. */
  rows: number[][];
}

export interface LivePlay {
  tick: number;
  start: "contact" | "steal" | "loose";
  /** A pitch that got away: the pitcher's doing, or the catcher's. */
  away: "wildPitch" | "passedBall" | null;
  /** Runner who left with the pitch and keeps going until the next bag. */
  going: PlayerId | null;
  launch: Launch | null;
  /** Where the batted ball comes down, or would have had nobody caught it. */
  landing: GroundSpot | null;
  /** Hit into foul ground: an out if it is caught, a foul once it isn't. */
  foul: boolean;
  bunt: boolean;
  /** Seconds less that the runners want to spare for an extra base, by their team's strategy. */
  dares?: number;
  ball: BallNow;
  fielders: FielderNow[];
  /** Lead runner first; the batter, if running, last. */
  runners: RunnerNow[];
  outsBefore: number;
  outs: OutMade[];
  scored: { id: PlayerId; tick: number }[];
  /** Every bag touched for the first time in this play. */
  reached: { id: PlayerId; bag: Bag; tick: number }[];
  /** Who got to the ball first. */
  firstUp: PlayerId | null;
  /** Players who handled the ball since the last out. */
  handled: PlayerId[];
  /** Mistakes. The scorer decides afterwards which of them were errors. */
  errors: {
    id: PlayerId;
    tick: number;
    how: "drop" | "throw";
    inAir: boolean;
    effort: Effort;
    /** A failed reception of a throw rather than a batted ball. */
    receivedThrow?: boolean;
    /** Bag where securing the throw in time would have retired a forced runner. */
    forceAt?: Bag;
  }[];
  caught: boolean;
  infieldFly: boolean;
  over: "fence" | "bounce" | "foul" | "outOfPlay" | null;
  throws: number;
  /** Who threw last, and when he let go. A ball that glances off somebody keeps its throw. */
  lastThrow?: { by: PlayerId; tick: number };
  /** Ticks in a row in which nothing was left to happen. */
  quiet: number;
  /** Steady control from people, with the tick it came in. */
  control: Record<PlayerId, { tick: number; intent: FieldIntent | RunIntent }>;
  /** What each player is trying to do, renewed every few ticks. */
  intents: Record<PlayerId, FieldIntent | RunIntent>;
  track: Track | null;
}

export type BatterResult =
  | "single"
  | "double"
  | "triple"
  | "homeRun"
  | "walk"
  | "intentionalWalk"
  | "hitByPitch"
  | "strikeout"
  | "out"
  | "error"
  | "fieldersChoice"
  | "sacrificeFly"
  | "sacrificeBunt";

/** What the referee decided once the ball is dead. */
export interface Ruling {
  outs: OutMade[];
  runs: { id: PlayerId; pitcher: PlayerId; earned: boolean; battedIn: boolean }[];
  bases: Situation["bases"];
  /** Null when the batter is still up. */
  batter: BatterResult | null;
  count: { balls: number; strikes: number };
}

export type Call = "ball" | "calledStrike" | "swingingStrike" | "foul" | "inPlay" | "hitBatter";

/** A swing the batter tried to hold up, and what the umpires made of it. */
export interface CheckedSwing {
  /** How far the bat came around, from 0 to 1. A proxy for intent, not a rulebook threshold. */
  reach: number;
  /** What was ruled, right or wrong. */
  went: boolean;
  /** Who made the final judgment. */
  by: "plate" | "first" | "third";
  /** Present on new referrals. The answer is by/went above. */
  appeal?: { initial: "ball"; requestedBy: "catcher" | "manager"; via: "plate" };
}

/** What is worth keeping of a live play once it is over. */
export interface PlaySummary {
  away: LivePlay["away"];
  steal: { runner: PlayerId; to: Bag; safe: boolean } | null;
  errors: PlayerId[];
  fieldedBy: FieldSpot | null;
  launch: Launch | null;
  /** Where the batted ball came down, or would have had nobody caught it. */
  landing: GroundSpot | null;
  /** Caught at the wall, on its way out: a home run taken away. */
  robbed?: true;
  track: Track | null;
}

/**
 * The pitch behind a ruling, with all that a review of the call needs. While a ball hit into foul
 * ground is in the air `call` says "inPlay"; it is settled, and announced, when the play is dead.
 */
export interface CalledPitch {
  flight: PitchFlight;
  call: Call;
  correct: boolean;
}

/**
 * Where the game stands within a pitch. Plain data, so a game can be saved at any of them.
 * The ball is live from `flight` until `dead`.
 */
export type Phase =
  | { at: "between" }
  | { at: "set" }
  | { at: "delivery"; plan: PitchPlan }
  | { at: "flight"; flight: PitchFlight }
  | { at: "plate"; flight: PitchFlight; swing: SwingAnswer; bunt: boolean }
  | {
      at: "live";
      play: LivePlay;
      /** The count to go on with, or null when this pitch ends the batter's turn. */
      count: { balls: number; strikes: number } | null;
      /** What the pitch itself already settled, such as a strikeout. */
      decided: BatterResult | null;
      pitch: CalledPitch;
    }
  /** Ruled, but not yet written on the scoreboard: the moment a call could be reviewed. */
  | {
      at: "dead";
      pickoff?: Pickoff;
      ruling: Ruling;
      play: PlaySummary | null;
      pitch: CalledPitch | null;
    }
  | { at: "final" };

export interface Game {
  /** Engine version that began it. */
  engine: string;
  /** Newer versions that played it on after it was reopened. */
  continuedBy: string[];
  setup: Setup;
  now: Situation;
  phase: Phase;
  /** Seats a person holds, as `seatKey` strings. Every other seat is the computer's. */
  held: string[];
  open: Question | null;
  /** What a person at bat or on the mound answered, until the next step uses it. */
  chosen: PitchPlan | SwingAnswer | null;
  /** Orders waiting for a legal moment. */
  waiting: Order[];
  /** Number of the next event. */
  nextEvent: number;
}

/**
 * How far to move a game. `now` takes the answer and the orders and doesn't move it at all, so
 * several changes can be made between two pitches.
 */
export type StopAt = "now" | "tick" | "phase" | "pitch" | "half" | "final";
