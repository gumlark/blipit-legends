import type { BodyMeasurements, GroundSpot, SwingAnswer, Weather } from "../contract";
import type { BodyResponse } from "./bodyResponse";
import type { Trunk } from "./bump";
import type { BatInterval } from "./measuredSwing";
import type { Mover, Name, Part, Pose, Thing } from "./solid";
import type { SwingBy } from "./swing";

/** Metric, right handed. Positive x toward first, y up and z toward the catcher. */
export interface Vector {
  x: number;
  y: number;
  z: number;
}

export interface BatTouch {
  status: "hit";
  /** Seconds since the start of the query. */
  time: number;
  point: Vector;
  normal: Vector;
  surfaceVelocity: Vector;
}

/** A flying, hopping or rolling ball at the end of a step of the physics. */
export interface BallMoment {
  /** Since it was hit. */
  seconds: number;
  /** Its centre. */
  position: Vector;
  spin: Vector;
  /** On the ground, not in the air. */
  down: boolean;
  /** What it struck in this step. The first time that it is down counts, however softly. */
  touch: Name | null;
}

/** A ball that has just met something, in m, m/s and rad/s. */
export interface MetBall {
  position: Vector;
  velocity: Vector;
  spin: Vector;
}

/** A ball and the glove around it at one moment, for somebody who moves as the hand did at first. The
 * middle of the palm begins at the origin. */
export interface InGlove {
  seconds: number;
  ball: Vector;
  pouch: { position: Vector; turn: { x: number; y: number; z: number; w: number } };
}

/** A bat that nothing holds back while it strikes, seen from its centre of mass. */
export interface FreeBat {
  parts: readonly Part[];
  pose: Required<Pose>;
  velocity: Vector;
  spin: Vector;
  mass: number;
  /** About its own axes, kg m². */
  inertia: Vector;
}

/** A glove that is held out for a ball, seen from its palm, with the open side towards -z. */
export interface HeldGlove {
  /** Fingers, web, thumb and heel. */
  walls: readonly Part[];
  /** The palm's leather, which is pushed back when the ball lands. */
  bottom: Part;
  /** Of glove, hand and forearm: kg, kg m², and the share of its speed the arm takes away a second. */
  mass: number;
  inertia: number;
  braked: number;
  /** The palm's leather by itself: kg, N/m, N s/m, and how many metres it gives. */
  sheet: { mass: number; push: number; brake: number; give: number };
}

/** Something on its way, for a short time in a straight line and without turning. */
export interface Moving {
  parts: readonly Part[];
  pose: Pose;
  velocity: Vector;
}

/** A synchronous subset of the shared physics port. The game never holds a WASM object. */
export interface BatPhysics {
  /** Trial only. The hitter plans against the read, before seeing the actual pitch. */
  measuredBat?(
    body: BodyMeasurements,
    by: SwingBy,
    cut: Extract<SwingAnswer, { swing: true }>,
  ): readonly BatInterval[] | undefined;
  /**
   * Moves a ball through the park until it lies still, or until `see` answers true. The same start
   * gives the same path on every device. It knows no rules: `see` says what a touch means.
   */
  flyBall?(
    ball: {
      position: Vector;
      velocity: Vector;
      spin: Vector;
      weather?: Weather;
      /** Whoever stands in the park, besides what always does. Nobody does in batting practice. */
      people?: readonly Thing[];
      /** Whoever moves in the meantime. */
      movers?: readonly Mover[];
    },
    see: (moment: BallMoment) => boolean,
  ): void;
  body?: BodyResponse;
  bodyFor?(measurements: BodyMeasurements): BodyResponse;
  /** Cumulative glove travel in metres from a driven shoulder and elbow.
   * Bare sweep fixtures can omit the arm. App games and benchmarks supply it. */
  tagArm?: {
    stepSeconds: number;
    standing: readonly number[];
    skid: readonly number[];
  };
  /** How a ball leaves a bat that it touches. Null if they don't push each other. Without it,
   * `rebound` in impact.ts works out the blow. */
  strike?(
    ball: { radius: number; mass: number; bounce: number; grip: number; sideways: number },
    met: MetBall,
    bat: FreeBat,
  ): { velocity: Vector; spin: Vector } | null;
  /** Where a ball is, and how fast (`seen`), as seen from the glove, `after` seconds from their first
   * touch. Null if it flies past. Without it, a rule in glove.ts decides what the glove holds. */
  flyInto?(
    ball: { radius: number; mass: number; bounce: number; grip: number },
    met: MetBall,
    glove: HeldGlove,
    after: number,
  ): (MetBall & { seen: Vector; way?: readonly InGlove[] }) | null;
  /** Where people who touch each other are after `seconds`, and how fast, by their weight and with
   * soft tissue around a hard core. `by` is the index of the strongest direct contact in this
   * group, or null for no touch. When a wall resists the blow, push excludes its reaction.
   * Without this port nobody pushes anybody. */
  jostle?(
    people: readonly (Trunk & {
      at: GroundSpot;
      velocity: GroundSpot;
      plant?: number;
      wall?: { at: GroundSpot; normal: GroundSpot };
    })[],
    seconds: number,
  ): {
    at: [x: number, z: number];
    velocity: [x: number, z: number];
    by: number | null;
    push?: GroundSpot;
  }[];
  /** Whether two things on their way touch within `seconds`, when and where. Null if they don't.
   * Without it, a tag is a ball-shaped glove against each limb by itself. */
  meet?(a: Moving, b: Moving, seconds: number): { seconds: number; at: Vector } | null;
  sweepSphereCapsule(query: {
    duration: number;
    sphere: { position: Vector; velocity: Vector; radius: number };
    capsule: {
      start: Vector;
      end: Vector;
      pivot: Vector;
      radius: number;
      angularVelocity: Vector;
    };
  }): BatTouch | { status: "miss" } | { status: "uncertain"; from: number; to: number };
}
