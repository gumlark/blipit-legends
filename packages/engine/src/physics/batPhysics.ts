import type { BodyMeasurements } from "../contract";
import type { BodyResponse } from "./bodyResponse";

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

/** A synchronous subset of the shared physics port. The game never holds a WASM object. */
export interface BatPhysics {
  body?: BodyResponse;
  bodyFor?(measurements: BodyMeasurements): BodyResponse;
  /** Cumulative glove travel in metres from a driven shoulder and elbow.
   * Bare sweep fixtures can omit the arm. App games and benchmarks supply it. */
  tagArm?: {
    stepSeconds: number;
    standing: readonly number[];
    skid: readonly number[];
  };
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
