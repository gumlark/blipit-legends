import * as afterSwing from "./clips/afterSwing";
import * as batting from "./clips/batting";
import * as betweenBat from "./clips/betweenBat";
import * as betweenField from "./clips/betweenField";
import * as battery from "./clips/betweenPitcher";
import * as blocking from "./clips/blocking";
import * as bucket from "./clips/bucket";
import * as catching from "./clips/catching";
import * as celebrating from "./clips/celebrating";
import * as everyone from "./clips/everyone";
import * as air from "./clips/fieldAir";
import * as base from "./clips/fieldBase";
import { fieldDive } from "./clips/fieldDive";
import * as ground from "./clips/fieldGround";
import { fieldLayout } from "./clips/fieldLayout";
import { fieldShuffle } from "./clips/fieldShuffle";
import { fieldStab } from "./clips/fieldStab";
import * as wall from "./clips/fieldWall";
import * as groundsWork from "./clips/groundsWork";
import * as habits from "./clips/habits";
import * as headgear from "./clips/headgear";
import * as liveBall from "./clips/liveBall";
import * as masked from "./clips/masked";
import * as pitching from "./clips/pitching";
import * as plunked from "./clips/plunked";
import * as rail from "./clips/rail";
import * as running from "./clips/running";
import type { ClipBuilder } from "./clips/shared";
import * as sliding from "./clips/sliding";
import * as umpiring from "./clips/umpiring";
import { type Gait, JOG, RUN, WALK } from "./gait";
import type { MotionName } from "./types";

export type LocomotionName =
  | "walk"
  | "jog"
  | "run"
  | "bat_walk"
  | "walk_greet"
  | "field_catch_run"
  | "crew_pull"
  | "crew_cart"
  | "crew_carry"
  | "crew_chalk"
  | "bucket_walk"
  | "bucket_jog";

export const GAITS: Record<LocomotionName, Gait> = {
  walk: WALK,
  jog: JOG,
  run: RUN,
  bat_walk: WALK,
  walk_greet: WALK,
  field_catch_run: RUN,
  crew_pull: JOG,
  crew_cart: WALK,
  crew_carry: JOG,
  crew_chalk: WALK,
  bucket_walk: WALK,
  bucket_jog: JOG,
};
export const isLocomotion = (name: MotionName): name is LocomotionName => name in GAITS;

export const CLIPS: Record<Exclude<MotionName, LocomotionName>, ClipBuilder> = {
  pitch_set: pitching.pitchSet,
  pitch_windup: pitching.pitchWindup,
  pitch_stretch: pitching.pitchStretch,
  pitch_recover: pitching.pitchRecover,
  catcher_crouch: catching.catcherCrouch,
  catcher_receive: catching.catcherReceive,
  catcher_throw: catching.catcherThrow,
  catcher_toss_knee: catching.catcherTossKnee,
  catcher_toss_crouch: catching.catcherTossCrouch,
  catcher_masked: masked.catcherMasked,
  catcher_block: blocking.catcherBlock,
  umpire_ready: catching.umpireReady,
  umpire_strike: umpiring.umpireStrike,
  umpire_strikeout: umpiring.umpireStrikeout,
  umpire_out: umpiring.umpireOut,
  umpire_safe: umpiring.umpireSafe,
  umpire_foul: umpiring.umpireFoul,
  umpire_fair: umpiring.umpireFair,
  umpire_masked: masked.umpireMasked,
  bat_stance: batting.batStance,
  bat_swing: batting.batSwing,
  bat_take: batting.batTake,
  bat_bunt: batting.batBunt,
  bat_bunt_recover: afterSwing.batBuntRecover,
  bat_recover: afterSwing.batRecover,
  bat_bunt_run: afterSwing.batBuntRun,
  bat_drop_run: batting.batDropRun,
  field_ready: ground.fieldReady,
  field_ground: ground.fieldGround,
  field_backhand: ground.fieldBackhand,
  field_shuffle: fieldShuffle,
  field_dive: fieldDive,
  field_catch_high: air.fieldCatchHigh,
  field_leap: air.fieldLeap,
  field_layout: fieldLayout,
  field_slide: sliding.fieldSlide,
  field_wall_catch: wall.fieldWallCatch,
  field_wall_leap: wall.fieldWallLeap,
  field_throw: ground.fieldThrow,
  field_toss: ground.fieldToss,
  field_target: base.fieldTarget,
  field_stretch_first: base.fieldStretchFirst,
  field_tag: base.fieldTag,
  field_pivot: base.fieldPivot,
  runner_lead: running.runnerLead,
  runner_break: running.runnerBreak,
  runner_tag: running.runnerTag,
  runner_tag_break: running.runnerTagBreak,
  slide_feet: sliding.slideFeet,
  slide_popup: sliding.slidePopup,
  slide_hook: sliding.slideHook,
  slide_head: sliding.slideHead,
  stand: everyone.stand,
  celebrate: celebrating.celebrate,
  dejected: celebrating.dejected,
  mask_off: headgear.maskOff,
  mask_on: headgear.maskOn,
  helmet_on: headgear.helmetOn,
  cap_on: headgear.capOn,
  cap_wipe: headgear.capWipe,
  mask_lift: headgear.maskLift,
  high_five: celebrating.highFive,
  clap: celebrating.clap,
  hop: celebrating.hop,
  handshake: celebrating.handshake,
  sit_bench: habits.sitBench,
  sit_habit: habits.sitHabit,
  sit_laugh: habits.sitLaugh,
  sit_talk_left: habits.sitTalkLeft,
  sit_talk_right: habits.sitTalkRight,
  sit_listen_left: habits.sitListenLeft,
  sit_listen_right: habits.sitListenRight,
  rail_lean: rail.railLean,
  rail_talk_left: rail.railTalkLeft,
  rail_talk_right: rail.railTalkRight,
  rail_listen_left: rail.railListenLeft,
  rail_listen_right: rail.railListenRight,
  warmup_throw: everyone.warmupThrow,
  pitch_rub: battery.pitchRub,
  pitch_rosin: battery.pitchRosin,
  pitch_basket: battery.pitchBasket,
  pitch_sign_nod: battery.pitchSignNod,
  pitch_sign_shake: battery.pitchSignShake,
  catcher_signs: battery.catcherSigns,
  catcher_rise: battery.catcherRise,
  catcher_rise_ball: battery.catcherRiseBall,
  catcher_squat: battery.catcherSquat,
  catcher_point: battery.catcherPoint,
  mound_talk: battery.moundTalk,
  bat_rest: betweenBat.batRest,
  bat_step_out: betweenBat.batStepOut,
  bat_plunked_high: plunked.batPlunkedHigh,
  bat_plunked_low: plunked.batPlunkedLow,
  bat_plunked_arm: plunked.batPlunkedArm,
  bat_plunked_tough: plunked.batPlunkedTough,
  bat_plunked_stare: plunked.batPlunkedStare,
  bat_plunked_hop: plunked.batPlunkedHop,
  bat_plunked_knee: plunked.batPlunkedKnee,
  bat_plunked_fall: plunked.batPlunkedFall,
  bat_plunked_fired: plunked.batPlunkedFired,
  bat_step_in: betweenBat.batStepIn,
  bat_nudge: betweenBat.batNudge,
  bat_relax: betweenBat.batRelax,
  bat_leave: betweenBat.batLeave,
  bat_gloves: betweenBat.batGloves,
  bat_loosen: betweenBat.batLoosen,
  bat_twist: betweenBat.batTwist,
  field_smooth: betweenField.fieldSmooth,
  field_creep: betweenField.fieldCreep,
  field_punch: betweenField.fieldPunch,
  field_outs: betweenField.fieldOuts,
  field_shrug: betweenField.fieldShrug,
  field_my_bad: betweenField.fieldMyBad,
  field_catch_chest: betweenField.fieldCatchChest,
  field_stab: fieldStab,
  idle_cap: betweenField.idleCap,
  idle_hips: betweenField.idleHips,
  idle_stretch: betweenField.idleStretch,
  idle_look: betweenField.idleLook,
  idle_fidget: betweenField.idleFidget,
  pitch_spent: habits.pitchSpent,
  habit_face: habits.habitFace,
  habit_cap: habits.habitCap,
  habit_think: habits.habitThink,
  habit_spit: habits.habitSpit,
  umpire_rise: betweenField.umpireRise,
  umpire_crouch: betweenField.umpireCrouch,
  umpire_dust: betweenField.umpireDust,
  umpire_count: betweenField.umpireCount,
  runner_settle: betweenField.runnerSettle,
  runner_extend: betweenField.runnerExtend,
  runner_retreat: betweenField.runnerRetreat,
  field_watch: liveBall.fieldWatch,
  field_drift: liveBall.fieldDrift,
  field_fake: liveBall.fieldFake,
  coach_wave: liveBall.coachWave,
  coach_stop: liveBall.coachStop,
  crew_hose: groundsWork.crewHose,
  crew_lay: groundsWork.crewLay,
  crew_lift: groundsWork.crewLift,
  bucket_hold: bucket.bucketHold,
  bucket_pour: bucket.bucketPour,
};
