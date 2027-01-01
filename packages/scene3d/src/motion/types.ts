import type { Vec3 } from "../field/geometry";

/**
 * Motion contract shared by the play-script builder, the pose solver and the renderer.
 *
 * Everything is in the actor's own frame, for a reference athlete 1.83 m tall: origin on the
 * ground between the feet, facing +z, the actor's LEFT is +x, +y up. Angles are radians.
 */
export type Quat = readonly [x: number, y: number, z: number, w: number];

/** How straight each finger is held out: 0 as the grip has it … 1 straight. */
export type Fingers = readonly [index: number, middle: number, ring: number, pinky: number];

/** Goal-space pose. The solver turns it into bone rotations with two-bone IK. */
export interface BodyPose {
  pelvis: Vec3;
  /** yaw (about y), pitch (about x, positive leans forward), roll (about z). */
  pelvisRot: Vec3;
  /** Relative to the pelvis, spread over the spine. Same component order. */
  chestRot: Vec3;
  /** Relative to the chest. */
  headRot: Vec3;
  /** Wrist goals. */
  handL: Vec3;
  handR: Vec3;
  /** Direction from wrist to knuckles, and the palm normal. */
  handDirL: Vec3;
  handDirR: Vec3;
  palmL: Vec3;
  palmR: Vec3;
  /** Directions the elbows and knees point toward. */
  elbowL: Vec3;
  elbowR: Vec3;
  kneeL: Vec3;
  kneeR: Vec3;
  /** Ankle goals, then foot yaw and pitch (positive = toe down). */
  footL: Vec3;
  footR: Vec3;
  footRotL: readonly [yaw: number, pitch: number];
  footRotR: readonly [yaw: number, pitch: number];
  /** How far each foot hangs from its shin, toes pointed, instead: 0 planted … 1 loose. */
  footLoose?: readonly [left: number, right: number];
  /** 0 open hand … 1 fist. */
  gripL: number;
  gripR: number;
  /** How far the bare hand is held in the glove, 0 to 1. */
  inGlove?: number;
  /** Fingers of the left and right hand held out on their own, whatever the grip. */
  fingers?: readonly [left: Fingers, right: Fingers];
  /** Unit direction from knob to barrel when a bat is held; null otherwise. */
  batDir: Vec3 | null;
  /** Each shoulder blade's turn on the chest, where the pose says it itself (a learned swing). */
  blades?: readonly [left: Quat, right: Quat];
  /** How far a swing by forces has taken over, for what only it has: 0 to 1, or 1 when not said. */
  learned?: number;
  /** Each foot's roll onto its side, left and right, likewise. */
  rolls?: readonly [left: number, right: number];
}

export type MotionName =
  // Pitcher
  | "pitch_set"
  | "pitch_windup"
  | "pitch_stretch"
  | "pitch_recover"
  // Catcher and umpire
  | "catcher_crouch"
  | "catcher_receive"
  | "catcher_throw"
  | "catcher_toss_knee"
  | "catcher_toss_crouch"
  | "catcher_masked"
  | "catcher_block"
  | "umpire_ready"
  | "umpire_strike"
  | "umpire_strikeout"
  | "umpire_out"
  | "umpire_safe"
  | "umpire_foul"
  | "umpire_fair"
  | "umpire_masked"
  // Batter
  | "bat_stance"
  | "bat_swing"
  | "bat_take"
  | "bat_bunt"
  | "bat_bunt_recover"
  | "bat_recover"
  | "bat_bunt_run"
  | "bat_drop_run"
  | "bat_walk"
  // Fielder
  | "field_ready"
  | "field_ground"
  | "field_backhand"
  | "field_shuffle"
  | "field_dive"
  | "field_catch_high"
  | "field_catch_run"
  | "field_leap"
  | "field_layout"
  | "field_slide"
  | "field_wall_catch"
  | "field_wall_leap"
  | "field_throw"
  | "field_toss"
  | "field_target"
  | "field_stretch_first"
  | "field_tag"
  | "field_pivot"
  // Runner
  | "runner_lead"
  | "runner_break"
  | "runner_tag"
  | "runner_tag_break"
  | "slide_feet"
  | "slide_popup"
  | "slide_hook"
  | "slide_head"
  // Locomotion (gait phase follows distance travelled, so planted feet stay planted)
  | "walk"
  | "jog"
  | "run"
  | "walk_greet"
  // The grounds crew: pulling something along behind, and pushing a cart
  | "crew_pull"
  | "crew_cart"
  | "crew_carry"
  | "crew_chalk"
  // A coach with a bucket of baseballs
  | "bucket_walk"
  | "bucket_jog"
  | "bucket_hold"
  | "bucket_pour"
  // The grounds crew, watering, and laying down and lifting a stencil
  | "crew_hose"
  | "crew_lay"
  | "crew_lift"
  // Everyone
  | "stand"
  | "celebrate"
  | "dejected"
  | "high_five"
  | "mask_off"
  | "mask_on"
  | "helmet_on"
  | "cap_on"
  | "cap_wipe"
  | "mask_lift"
  | "clap"
  | "hop"
  | "handshake"
  | "sit_bench"
  | "warmup_throw"
  // Between plays: one-shots that start and end in a neutral pose (see clips/neutral.ts)
  | "pitch_rub"
  | "pitch_rosin"
  | "pitch_basket"
  | "pitch_sign_nod"
  | "pitch_sign_shake"
  | "catcher_signs"
  | "catcher_rise"
  | "catcher_rise_ball"
  | "catcher_squat"
  | "catcher_point"
  | "mound_talk"
  | "bat_rest"
  | "bat_step_out"
  // Hit by a pitch, above or below the belt
  | "bat_plunked_high"
  | "bat_plunked_low"
  | "bat_plunked_arm"
  | "bat_plunked_tough"
  | "bat_plunked_stare"
  | "bat_plunked_hop"
  | "bat_plunked_knee"
  | "bat_plunked_fall"
  | "bat_plunked_fired"
  | "bat_step_in"
  | "bat_nudge"
  | "bat_relax"
  | "bat_leave"
  | "bat_gloves"
  | "bat_loosen"
  | "bat_twist"
  | "field_smooth"
  | "field_creep"
  | "field_punch"
  | "field_outs"
  // After a ball that dropped between two of them: "I thought you had it", and "my fault"
  | "field_shrug"
  | "field_my_bad"
  | "field_catch_chest"
  // A ball hit back so hard that only the glove gets there
  | "field_stab"
  | "idle_cap"
  | "idle_hips"
  | "idle_stretch"
  | "idle_look"
  | "idle_fidget"
  | "pitch_spent"
  | "habit_face"
  | "habit_cap"
  | "habit_think"
  | "habit_spit"
  // On the bench: from the seated pose and back to it
  | "sit_habit"
  | "sit_laugh"
  | "sit_talk_left"
  | "sit_talk_right"
  | "sit_listen_left"
  | "sit_listen_right"
  // Forearms on the dugout rail
  | "rail_lean"
  | "rail_talk_left"
  | "rail_talk_right"
  | "rail_listen_left"
  | "rail_listen_right"
  | "umpire_rise"
  | "umpire_crouch"
  | "umpire_dust"
  | "umpire_count"
  | "runner_settle"
  | "runner_extend"
  | "runner_retreat"
  // Away from the ball while it is live
  | "field_watch"
  | "field_drift"
  | "field_fake"
  | "coach_wave"
  | "coach_stop";

export type MotionMarker = "release" | "contact" | "catch" | "plant" | "touch" | "call";

/** Seconds in which one motion turns into the next. */
export const BLEND_SECONDS = 0.22;

export interface MotionInfo {
  /** Seconds at natural athletic speed. Looping motions report one cycle. */
  duration: number;
  loop: boolean;
  /** Seconds that the movement goes on past its end, for whatever takes over to blend with. */
  runsOn?: number;
  /** Motion-local times of the physical contacts that everything else synchronizes to. */
  markers: Partial<Record<MotionMarker, number>>;
}

export interface MotionParams {
  /** Throwing hand for pitchers and fielders; batting side for batters. */
  side: "L" | "R";
  /** Ground speed in m/s and distance travelled in metres; used by locomotion only. */
  speed?: number;
  travelled?: number;
  /**
   * The journey's steps, from `planMotionSteps`. With them, step length and time on the ground fit
   * the speed at every moment; without them every step has the gait's own length.
   */
  footfalls?: readonly { at: number; speed: number; push: number; rise?: number; aside?: number }[];
  /** How fast the way ahead turns to the left, radians a second; runners lean into it. */
  turning?: number;
  /**
   * The bend of the way: where someone faces and stands so many metres ahead, or behind when
   * negative, in the actor's frame. Feet are put down along it; straight on when left out.
   */
  way?: (ahead: number) => { x: number; z: number; yaw: number };
  /** Stable 0–1 values from the player's identity, for personal style. */
  style?: number;
  /** `catcher_signs`: how many fingers to show, when, in seconds from the start, and how long. */
  signs?: readonly { at: number; fingers: number; shown: number }[];
  /** `pitch_sign_nod`: seconds longer that the pitcher reads a row of signs. */
  reads?: number;
  /**
   * Height relative to the reference athlete, for leaning on a rail that is as high for everyone. For
   * `field_catch_run`, metres up at which the ball comes in. For `field_catch_chest`, the same
   * distance in the reference body’s frame.
   */
  height?: number;
  /**
   * Where the bat meets, or the glove receives, the ball, in the actor's frame. What a jog or run
   * keeps its eyes on.
   */
  target?: Vec3;
  /**
   * Where a swing sends the ball. `pull` runs from -1, the opposite field, to 1, the batter's own
   * side; `loft` from -1, on the ground, to 1, in the air. Changes the turn, barrel and finish.
   */
  aim?: { pull: number; loft: number };
  /**
   * How somebody meant to swing, whatever came of it: from -1, a chop, to 1, an uppercut. Sets the
   * finish of a swing and where the way back from it starts, instead of `aim.loft`.
   */
  shape?: number;
  /** Physical bat at contact in the hitter's local coordinates, before handedness mirroring. */
  impact?: {
    pivot: Vec3;
    direction: Vec3;
    omega: Vec3;
    gripOffset: number;
    /** Transient practice only. Offset from the scheduled cut in seconds,
     * with its measured intervals already transformed into the batter's frame. */
    drill?: boolean;
    phase?: number;
    stroke?: readonly {
      offset: number;
      duration: number;
      pivot: Vec3;
      velocity: Vec3;
      direction: Vec3;
      omega: Vec3;
    }[];
  };
  /** Follows straight on from a run, so the body arrives with its speed. */
  running?: boolean;
  /** `catcher_throw`: steps clear of a batter who stands on the throwing side. */
  clear?: boolean;
  /** Everything a pitcher does from the sign to the throw: whose delivery it is. */
  form?: PitchingForm;
  /**
   * `pitch_windup` and `pitch_stretch`: metres farther down the mound that this throw carries the
   * reference athlete, for a ball that is let go farther out. No farther than legs go.
   */
  strides?: number;
  /** `field_ground` and `field_backhand`: comes up facing the way he bent down, as somebody does who won't throw. */
  keeps?: boolean;
  /** `field_pivot`: radians to the left from where the ball comes from to where it goes. */
  turn?: number;
  /**
   * `field_shuffle`: metres to cover, radians to turn on the way, and how long it may take.
   * `upright` walks backward out of standing, instead of low side steps out of the ready stance.
   */
  slide?: { x: number; z: number; yaw: number; seconds: number; upright?: boolean };
}

/** How one pitcher throws, the same for every pitch he ever makes. */
export interface PitchingForm {
  /** From -1, sidearm, through 0, three-quarters, to 1, straight over the top. */
  slot: number;
  /** How high the front knee comes up, from 0, a slide step, to 1, up at the chest. */
  kick: number;
  /** How far he turns his back to the plate with the knee up, 0 to 1. */
  coil: number;
  /** How high glove and ball go before the kick, from 0, at the belt, to 1, over the head. */
  hands: number;
  /** How far the throw carries him over the front leg afterward, 0 to 1. */
  follow: number;
  /** Where the hands wait before the pitch: -1 at the belt, 0 before the chest, 1 under the chin. */
  carries: number;
  /** How straight the lifted leg is kicked out, from 0, the shin hanging, to 1. */
  leg: number;
}

export type SampleMotion = (name: MotionName, t: number, params: MotionParams) => BodyPose;
/** Some lengths depend on `style`; pass the params a motion will be played with. */
export type GetMotionInfo = (motion: MotionName, params?: Partial<MotionParams>) => MotionInfo;

export const BONES = [
  "pelvis",
  "spine_01",
  "spine_02",
  "spine_03",
  "neck_01",
  "head",
  "clavicle_l",
  "upperarm_l",
  "lowerarm_l",
  "hand_l",
  "clavicle_r",
  "upperarm_r",
  "lowerarm_r",
  "hand_r",
  "thigh_l",
  "calf_l",
  "foot_l",
  "ball_l",
  "thigh_r",
  "calf_r",
  "foot_r",
  "ball_r",
  "fingers_l",
  "fingers_r",
  "thumb_l",
  "thumb_r",
] as const;
export type BoneName = (typeof BONES)[number];

/**
 * Bind-pose skeleton. Every bone is bound with an identity orientation, so a bone's local
 * rotation is simply its world rotation relative to its parent's.
 */
export interface SkeletonRest {
  bones: Record<BoneName, { parent: BoneName | null; position: Vec3 }>;
}

export interface SolvedPose {
  fingers?: BodyPose["fingers"];
  pelvisPosition: Vec3;
  rotations: Record<BoneName, Quat>;
}

export type SolvePose = (pose: BodyPose, rest: SkeletonRest) => SolvedPose;
