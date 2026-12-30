import type { BodyMeasurements, Weather } from "../contract";
import type { BodyResponse } from "./bodyResponse";
import type { Name, Part, Pose, Thing } from "./solid";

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

/** A synchronous subset of the shared physics port. The game never holds a WASM object. */
export interface BatPhysics {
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
