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
