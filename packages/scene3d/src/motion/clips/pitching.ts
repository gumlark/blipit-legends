import type { Vec3 } from "../../field/geometry";
import type { ArmGoal } from "../arms";
import { hand } from "../arms";
import { styled } from "../clip";
import {
  gloveArm,
  mixMoment,
  type Moment,
  playTake,
  recordedEvents,
  recordedMoment,
  rise,
  throwingWrist,
  tipped,
} from "../recorded/fielding";
import { buildTrack, type Keys, sampleTrack } from "../tracks";
import type { PitchingForm } from "../types";
import { axisAngle, DEG, lerp, rotate } from "../vec";
import type { AuthoredClip, ClipBuilder } from "./shared";
import {
  at,
  heldReady,
  key,
  READY,
  readyArmL,
  readyArmR,
  STAND,
  standArmL,
  standArmR,
  still,
  stillArm,
} from "./shared";

/**
 * Right-handed delivery, origin on the rubber, home plate along +z. The body is sideways in the
 * set position, so its yaw is about -90 degrees (chest toward third base).
 */
export const HOME_LOOK = [0, 0.8, 18.4];
export const SET = {
  pelvis: [-0.02, 0.965, 0.19],
  hips: [-88, 4, 0],
  chest: [-2, 7, 0],
  footL: [-0.1, 0, 0.42, -80, 0],
  footR: [-0.1, 0, 0.0, -90, 0],
};
/** How far the leather is shut around a hand: it gives way to it. */
export const AROUND_HAND = 0.25;
/** How far that hand is shut, around the ball. */
export const HOLDS_BALL = 0.7;
/**
 * Both arms with the hands together, by how high the glove is held: `[up, out, forward, turn, flex,
 * ...elbow]`. The glove's open side is toward him, so the hand goes in from above and behind.
 */
const GLOVE_FACES_HIM: Keys = [
  [-0.44, -0.09, 0.27, -60, 36, 0.4, -0.66, -0.7],
  [-0.24, -0.09, 0.28, -60, 30, 0.35, -0.66, -0.72],
  [-0.04, -0.1, 0.31, -47, 22, 0.33, -0.69, -0.7],
  [0.15, -0.08, 0.33, -43, 22, 0.35, -0.82, -0.25],
  [0.35, -0.08, 0.34, -47, 22, 0.37, -0.79, 0.06],
  [0.5, -0.09, 0.33, -60, 29, 0.33, -0.75, 0.23],
  [0.66, -0.22, 0.2, -60, 43, 0.35, -0.55, 0.46],
];
/** The other hand just outside that opening: `[glove's height, out, up, forward, turn, flex, ...elbow]`. */
const BESIDE_GLOVE: Keys = [
  [-0.44, -0.02, -0.34, 0.18, 24, -16, 0.75, -0.65, -0.2],
  [-0.24, -0.04, -0.13, 0.13, 57, 3, 0.79, -0.61, -0.14],
  [-0.04, -0.02, -0.01, 0.17, 51, 1, 0.83, -0.55, -0.02],
  [0.15, -0.02, 0.07, 0.27, 50, -24, 0.83, -0.55, 0.03],
  [0.35, -0.03, 0.25, 0.34, 27, -28, 0.83, -0.54, 0.08],
  [0.5, -0.01, 0.42, 0.27, 13, -11, 0.84, -0.52, 0.13],
  [0.66, 0.08, 0.49, 0.13, 7, -8, 0.8, -0.53, 0.22],
];
const facesHim = buildTrack(GLOVE_FACES_HIM);
const beside = buildTrack(BESIDE_GLOVE);
/** Metres below the shoulder where the glove usually waits. */
const WAITS = -0.24;
/** Both hands together, the glove this far above the shoulder. `handInGlove` then puts the hand in. */
export const together = (up: number): { armL: ArmGoal; armR: ArmGoal } => {
  const [outL, forwardL, turnL, flexL, ...elbowL] = sampleTrack(facesHim, up);
  const [outR, upR, forwardR, turnR, flexR, ...elbowR] = sampleTrack(beside, up);
  return {
    armL: hand("l", [outL, up, forwardL], {
      elbow: elbowL as unknown as Vec3,
      turn: turnL,
      flex: flexL,
    }),
    armR: hand("r", [outR, upR, forwardR], {
      elbow: elbowR as unknown as Vec3,
      turn: turnR,
      flex: flexR,
    }),
  };
};
export const { armL: setArmL, armR: setArmR } = together(WAITS);

/** Someone who throws in no way of his own, as the recorded men do. */
export const PLAIN: PitchingForm = {
  slot: 0,
  kick: 0.35,
  coil: 0,
  hands: 0,
  follow: 0.5,
  carries: 0,
  leg: 0,
};
/** Metres somebody's hands wait above the usual place, or below it. */
const CARRIED = 0.2;
/** Glove and ball while he waits: at the belt, in front of the chest or under the chin. */
export const waiting = ({ carries }: PitchingForm): { armL: ArmGoal; armR: ArmGoal } =>
  together(WAITS + carries * CARRIED);

export const pitchSet: ClipBuilder = ({ style, form = PLAIN }) => ({
  ...heldReady(style, 0.25),
  pelvis: still(SET.pelvis),
  hips: still(SET.hips),
  chest: still(SET.chest),
  look: still(HOME_LOOK),
  armL: stillArm(waiting(form).armL),
  armR: stillArm(waiting(form).armR),
  footL: still(SET.footL),
  footR: still(SET.footR),
  inGlove: [[0, 1, 0]],
  gripL: [[0, AROUND_HAND]],
  gripR: [[0, HOLDS_BALL]],
  waves: [{ on: "chest", at: 1, size: 0.8, cycles: 3 }],
});

interface Tempo {
  /** Front foot starts up, knee at the top, front foot lands, ball leaves the hand, back foot lands. */
  lift: number;
  top: number;
  plant: number;
  release: number;
  land: number;
  end: number;
  /** Height of the lifted foot. */
  kick: number;
  form: PitchingForm;
  /** Whose delivery it is. */
  style: number;
  /** Metres farther toward the plate that the throw takes him. */
  strides: number;
  /** Steps back off the rubber with the front foot before the leg kick. */
  rocker: boolean;
}

const RUBBER = -0.1;
/**
 * The recorded men stride 66 percent of their height, professionals 75 to 85 (Fleisig et al. 1999):
 * everything goes this much farther toward the plate, on lower hips.
 */
const LONGER = 1.16;
const LOWER = 0.09;
const strided = (row: readonly number[], lower = 0): number[] => {
  const [x, y, z, ...rest] = row;
  return [x + RUBBER, y - lower, z * LONGER, ...rest];
};
/** How far from the rubber the front foot of the reference athlete comes down at most. */
const LONGEST = 1.6;
/** Degrees that the chest goes farther down for each metre that he goes farther out. */
const BENDS_AFTER = 30;
/** How far the throw carries the pitcher past where the front foot landed. */
const CARRY = 0.26;
/** Where the lifted leg hangs at the top: knee up, shin down, as professionals carry it. */
const HANGING = (kick: number): readonly number[] => [
  // A higher foot goes farther out, or the thigh would fold past the chest.
  -0.42 - 0.5 * Math.max(0, kick - 0.62),
  kick,
  0.12,
  -98,
  24,
];
/** Where it goes instead when it is kicked out straight, away from the body. */
const STRAIGHT = (kick: number): readonly number[] => [-0.76, kick + 0.12, 0.2, -98, -12];

/** Metres above the shoulder where glove and hand are while the knee is up. */
const gathers = (style: number): number => styled(style, -0.2, -0.04);

/**
 * Degrees each recorded man's trunk is brought over toward the glove side as the ball leaves, so
 * that it leans about 30 that way (13 toward the arm as the front foot lands), as measured on
 * hundreds of professionals. That is what lifts the ball to where they let it go: the recorded men
 * release it 30 centimetres lower.
 */
const OVER = { pitchA: 15, pitchB: 44 } as const;
/** How far the front leg braces and lifts the hips again as the ball leaves. */
const BRACED = { pitchA: 0.1, pitchB: 0.03 } as const;
/** Degrees the trunk goes on down after the ball is gone, hips and chest. */
const BOW = { pitchA: [12, 14], pitchB: [20, 22] } as const;
/** How far the back foot flies up behind meanwhile. */
const BACK_KICK = 0.42;
/** Some throw themselves after the ball less than others. */
const thrownAfter = (style: number): number => lerp(0.65, 1, (style * 2) % 1);
/**
 * The upper arm stays square to the trunk whatever the slot: a sidearmer is one who stands up
 * straight as he throws. So the slot is mostly in the trunk's lean, degrees, and a little in the arm.
 */
const LEANS = 20;
/** Metres by which his glove stays higher on the chest, or it would hang at the hips with him over it. */
const TUCKED_HIGHER = 0.12;
const lifted = (arm: ArmGoal, by: number): ArmGoal => ({
  ...arm,
  at: [arm.at[0], arm.at[1] + by, arm.at[2]],
});
const ARM_DROPS = 14;
/** Metres somebody straight over the top stands taller on the front leg. */
const STANDS_TALL = 0.08;
/** Degrees the hips turn on, away from the plate, with the knee up. */
const TURNS_BACK = 55;
/** Turns the lifted foot round with the hips, or the thigh would be left behind. */
const swungBack = ([x, y, z, yaw, ...rest]: readonly number[], degrees: number): number[] => {
  const [sin, cos] = [Math.sin(-degrees * DEG), Math.cos(degrees * DEG)];
  return [x * cos + z * sin, y, z * cos - x * sin, yaw - degrees, ...rest];
};
/** Seconds the arms take to go their own ways. */
const PARTS = 0.35;
/** Metres glove and ball go up before the kick. */
const RAISED = 0.62;
const lowered = (arm: ArmGoal, degrees: number): ArmGoal => {
  const turn = axisAngle([0, 0, 1], degrees * DEG);
  return { ...arm, at: rotate(turn, arm.at), elbow: rotate(turn, arm.elbow) };
};
/** How much taller they stand on the back leg than the recorded men while the knee is up. */
const TALL = 0.05;
/** What is left of the height of the recorded front foot on its way down the mound. */
const LOW_STEP = 0.4;

/** A recorded pitcher from the set position to the fielding position in front of the mound. */
const delivery = (tempo: Tempo): AuthoredClip => {
  const { lift, plant, release: r, land, end, kick, rocker, style, form } = tempo;
  // The same pitcher throws from both starts. Vary the time spent gathering
  // over the rubber, leaving the plant, release and follow-through on their marks.
  const take = style < 0.5 ? "pitchA" : "pitchB";
  const top = tempo.top + styled(style, -0.06, 0.06);
  // Keep both hands together through the start of the stride. An early knee peak
  // gives the pitcher longer to gather before the glove and throwing arm part.
  const handBreak = lerp(top, plant, 0.1);
  const events = recordedEvents(take);
  const lands = recordedMoment(take, events.plant).footL[2] * LONGER;
  const farther = Math.max(0, Math.min(tempo.strides, LONGEST - lands));
  const pace: Keys = [
    [0, events.lift - (rocker ? lift * 0.62 : lift)],
    [lift, events.lift],
    [top, events.top],
    [plant, events.plant],
    [r, events.release],
    [r + 0.12, events.release + 0.13],
    [land, events.land],
    [end, events.land + 0.2],
  ];
  const after = thrownAfter(style) * lerp(0.5, 1.3, form.follow);
  const setMoment: Moment = { ...SET, ...waiting(form) };
  /** Seconds the foot takes to come down again, longer from higher up. */
  const comesDown = 0.2 + 0.6 * Math.max(0, kick - 0.55);
  const hanging = swungBack(
    HANGING(kick).map((v, i) => lerp(v, STRAIGHT(kick)[i], form.leg)),
    TURNS_BACK * form.coil,
  );
  const landed = recordedMoment(take, events.land);
  // The throw carries him on: the back foot comes down past the front one, which has to catch up.
  const exit = {
    x: landed.footL[0] + RUBBER - READY.footL[0],
    z: landed.footL[2] * LONGER - READY.footL[2] + CARRY + farther,
    yaw: 0,
  };
  const ready: Moment = {
    pelvis: at(0, READY.pelvis, exit.x, exit.z).slice(1),
    hips: READY.hips,
    chest: READY.chest,
    armL: readyArmL,
    armR: readyArmR,
    footL: at(0, READY.footL, exit.x, exit.z).slice(1),
    footR: at(0, READY.footR, exit.x, exit.z).slice(1),
  };
  /** The hips go on over a front foot that lands farther out, and pull the back one off the rubber. */
  const goesOn = (moment: Moment, t: number): Moment => {
    const by = (row: readonly number[], metres: number): number[] =>
      row.map((v, i) => (i === 2 ? v + metres : v));
    const [yaw, bend, roll] = moment.chest;
    const down = BENDS_AFTER * farther * rise(t, plant - 0.06, r) * (1 - rise(t, r + 0.1, r + 0.4));
    return {
      ...moment,
      pelvis: by(moment.pelvis, farther * rise(t, top, r)),
      chest: [yaw, bend + down, roll],
      footL: by(moment.footL, farther * rise(t, top, plant)),
      footR: by(moment.footR, farther * rise(t, plant - 0.08, r + 0.02)),
    };
  };
  const shape = (recorded: Moment, t: number): Moment => {
    let moment: Moment = {
      ...recorded,
      pelvis: strided(
        recorded.pelvis,
        LOWER * rise(t, top, plant - 0.14) * (1 - rise(t, r + 0.1, land)) -
          TALL * rise(t, lift, top - 0.1) * (1 - rise(t, top + 0.05, top + 0.3)) -
          (BRACED[take] + STANDS_TALL * Math.max(0, form.slot)) *
            rise(t, plant - 0.02, r) *
            (1 - rise(t, r + 0.06, r + 0.3)),
      ),
      footL: strided(recorded.footL),
      footR: strided(recorded.footR),
      armL: lifted(
        gloveArm(recorded.armL, t, { opens: handBreak, plant, release: r }),
        TUCKED_HIGHER *
          Math.max(0, form.slot) *
          rise(t, plant - 0.06, r - 0.01) *
          (1 - rise(t, r + 0.08, r + 0.4)),
      ),
      armR: lowered(
        throwingWrist(recorded.armR, t - r),
        -form.slot * ARM_DROPS * rise(t, plant - 0.2, r - 0.02) * (1 - rise(t, r + 0.08, r + 0.4)),
      ),
    };
    // Over the front leg as the arm comes round.
    const over = rise(t, plant - 0.06, r - 0.01) * (1 - rise(t, r + 0.08, r + 0.4));
    moment = { ...moment, ...tipped(moment, (OVER[take] + form.slot * LEANS) * over) };
    // Some show the batter their back before they go.
    const coiled = form.coil * rise(t, lift, top) * (1 - rise(t, top + 0.05, plant - 0.1));
    const [facing, ...bent] = moment.hips;
    moment = { ...moment, hips: [facing - TURNS_BACK * coiled, ...bent] };
    // The recorded men kick the leg out straight; the foot is brought in under the knee.
    const hung = lerp(1, 0.75, form.kick) * rise(t, lift, top) * (1 - rise(t, top, plant - 0.08));
    moment = {
      ...moment,
      footL: mixMoment(moment, { ...moment, footL: hanging }, { footL: hung }).footL,
    };
    // Then it goes down first and out along the slope, rather than over a hurdle.
    const [outX, high, far, ...turnedOut] = moment.footL;
    const low = high * lerp(1, LOW_STEP, rise(t, top, top + comesDown));
    // Its knee stays a little bent until the heel is about to land.
    const back = 0.06 * rise(t, top + 0.12, plant - 0.18) * (1 - rise(t, plant - 0.14, plant));
    const out = [outX, Math.max(low, Math.min(high, 0.05)), far - back, ...turnedOut];
    moment = { ...moment, footL: out };
    // The ball stays in the glove until the knee comes down.
    const raised = rocker ? rise(t, 0.08, lift * 0.75) * (1 - rise(t, lift, top)) : 0;
    const clasped = 1 - rise(t, handBreak + 0.05, handBreak + PARTS);
    const up =
      lerp(WAITS + form.carries * CARRIED, gathers(style), rise(t, 0, lift + 0.1)) +
      form.hands * RAISED * raised;
    moment = mixMoment(moment, { ...moment, ...together(up) }, { armL: clasped, armR: clasped });
    if (!rocker) {
      // It is picked up before it goes anywhere.
      const [x, y, ...rest] = moment.footL;
      const up = 0.05 * rise(t, 0.02, 0.1) * (1 - rise(t, lift, top));
      moment = { ...moment, footL: [x, y + up, ...rest] };
    }
    // Out of the set position. The front foot leaves it in the air, the back one never does.
    const joined = 1 - rise(t, 0, rocker ? lift * 0.8 : lift + 0.18);
    const front = rocker ? 1 : 1 - rise(t, 0.05, top);
    moment = mixMoment(moment, setMoment, {
      body: joined,
      armL: 0,
      armR: 0,
      footL: rocker ? 0 : front,
    });
    if (farther) moment = goesOn(moment, t);
    // Into the fielding position.
    const settled = mixMoment(moment, ready, {
      body: rise(t, r + 0.18, end - 0.14),
      footL: rise(t, land + 0.03, end - 0.09),
      footR: rise(t, r + 0.2, land - 0.02),
    });
    const [x, y, ...rest] = settled.footL;
    const step = 0.06 * rise(t, land - 0.03, land + 0.12) * (1 - rise(t, land + 0.18, end - 0.06));
    // The back foot stays clear of the dirt until it is where it is going.
    const [backX, backY, backZ, ...turned] = settled.footR;
    const clear = 0.03 * rise(t, r + 0.2, r + 0.3) * (1 - rise(t, land - 0.12, land - 0.02));
    // The throw pulls the chest down over the front leg, and the back foot flies up.
    const bow = after * rise(t, r - 0.02, r + 0.24) * (1 - rise(t, r + 0.4, end - 0.06));
    const kicked = after * BACK_KICK * rise(t, r + 0.06, r + 0.26) * (1 - rise(t, r + 0.27, land));
    // It is dragged off the rubber by the hips, and its knee bends as it goes up.
    const dragged =
      0.06 * rise(t, plant - 0.04, r - 0.06) * (1 - rise(t, r + 0.1, r + 0.4)) + 0.3 * kicked;
    const [hipYaw, hipBend, hipRoll] = settled.hips;
    const [yaw, bend, roll] = settled.chest;
    return {
      ...settled,
      hips: [hipYaw, hipBend + BOW[take][0] * bow, hipRoll],
      chest: [yaw, bend + BOW[take][1] * bow, roll],
      footL: [x, y + step, ...rest],
      footR: [backX, backY + clear + kicked, backZ + dragged, ...turned],
    };
  };
  const played = playTake({ take, pace, from: 0, to: end, shape });
  return {
    ...played,
    duration: end,
    loop: false,
    markers: { plant, release: r },
    exit,
    look: [
      [0, ...HOME_LOOK],
      [end, ...HOME_LOOK],
    ],
    footL: (rocker ? rockerStep(played.footL, lift) : played.footL).map(
      ([t, x, y, z, yaw, heel, splay = 0, loose = 0]) => {
        const kicks = rise(t, lift * 0.3, lift * 0.8) * (1 - rise(t, plant - 0.12, plant));
        return [t, x, y, z, yaw, heel, splay, loose, kicks];
      },
    ),
    // Back out the way it went in, before the arms go their own ways.
    inGlove: [
      [0, 1, 0],
      [handBreak - 0.02, 1, 0],
      [handBreak + 0.08, 1, 0.13],
      [handBreak + 0.18, 0, 0.2],
    ],
    gripL: [
      [0, AROUND_HAND],
      [handBreak + 0.1, AROUND_HAND],
      [plant, 0.45],
      [end, 0.4],
    ],
    gripR: [
      [0, HOLDS_BALL],
      [r - 0.01, 0.7],
      [r + 0.02, 0.2],
      [end, 0.35],
    ],
  };
};

/** From beside the other foot to where the recorded windup has it, behind and to the side. */
const rockerStep = (recorded: Keys, lift: number): Keys => {
  const [down, back] = [0.07, lift * 0.72];
  const spot = recorded.find(([t]) => t >= back) as readonly number[];
  const reach = (k: number): number[] => SET.footL.map((v, c) => lerp(v, spot[c + 1], k));
  const middle = reach(0.55);
  return [
    key(0, SET.footL),
    key(down, SET.footL),
    [(down + back) / 2, middle[0], 0.07, middle[2], middle[3], 14],
    ...recorded.filter(([t]) => t >= back),
  ];
};

/** Metres up to which a foot comes with the knee at the chest. */
const HIGHEST = 0.86;

export const pitchWindup: ClipBuilder = ({ style, form = PLAIN, strides = 0 }) =>
  delivery({
    strides,
    lift: 0.6,
    top: 1.12,
    plant: 1.66,
    release: 1.8,
    land: 2.38,
    end: 2.75,
    kick: Math.min(HIGHEST, styled(style, 0.5, 0.66) + (form.kick - PLAIN.kick) * 0.9),
    form,
    style,
    rocker: true,
  });

/** With runners on: straight from the set, a quicker and lower leg lift. */
export const pitchStretch: ClipBuilder = ({ style, form = PLAIN, strides = 0 }) =>
  delivery({
    strides,
    lift: 0.08,
    top: 0.42,
    plant: 0.88,
    release: 1.02,
    land: 1.6,
    end: 1.97,
    kick: styled(style, 0.26, 0.4) + (form.kick - PLAIN.kick) * 0.45,
    form,
    style,
    rocker: false,
  });

/** From the fielding position back to standing tall. */
export const pitchRecover: ClipBuilder = () => ({
  duration: 1.3,
  loop: false,
  markers: {},
  pelvis: [key(0, READY.pelvis), key(0.25, READY.pelvis), key(1.05, STAND.pelvis)],
  hips: [key(0, READY.hips), key(0.25, READY.hips), key(1.05, STAND.hips)],
  chest: [key(0, READY.chest), key(0.3, READY.chest), key(1.15, STAND.chest)],
  look: [
    [0, 0, 1, 18],
    [1.3, 0, 1.5, 15],
  ],
  armL: [
    [0, readyArmL],
    [0.3, readyArmL],
    [1.2, standArmL],
  ],
  armR: [
    [0, readyArmR],
    [0.3, readyArmR],
    [1.1, standArmR],
  ],
  footL: [
    key(0, READY.footL),
    key(0.35, READY.footL),
    [0.52, 0.26, 0.05, 0.12, 14, 12],
    key(0.7, STAND.footL),
  ],
  footR: [
    key(0, READY.footR),
    key(0.7, READY.footR),
    [0.86, -0.26, 0.05, 0.07, -15, 12],
    key(1.04, STAND.footR),
  ],
});
