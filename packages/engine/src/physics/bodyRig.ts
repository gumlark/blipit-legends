/** One sample of an articulated athlete. Points are metres from the
 * ground below the starting pelvis, +x forward, +y up, +z to the right.
 * The left limb leads, the right arm throws. Mirror at the point of use. */
type Point = [number, number, number];

export interface BodyFrame {
  pelvis: Point;
  chest: Point;
  head: Point;
  kneeL: Point;
  kneeR: Point;
  footL: Point;
  footR: Point;
  elbowL: Point;
  elbowR: Point;
  handL: Point;
  handR: Point;
  /** Centre of mass and throwing hand in metres per second. */
  velocity: Point;
  handVelocity: Point;
  /** Net ground impulse in newton-seconds during this sample interval. */
  groundImpulse: Point;
  /** Forward trunk angle and axial rotation in radians. */
  lean: number;
  twist: number;
}

/** Reusable movement responses, measured once by the physics adapter.
 * Plain numbers keep a physics world out of the game state and replays. */
export interface BodyRig {
  heightCm: number;
  stepSeconds: number;
  /** Locked player measurements before the ball and glove. Absent in older profiles. */
  body?: { heightCm: number; weightKg: number; bulk: number; softness: number };
  massKg: number;
  grip: number;
  run: BodyFrame[];
  slide: BodyFrame[];
  field: BodyFrame[];
  throw: BodyFrame[];
  /** The same upper body effort with one knee planted after a skid. */
  knees?: BodyFrame[];
}
