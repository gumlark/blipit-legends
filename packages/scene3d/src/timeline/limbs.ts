import type { Vec3 } from "../field/geometry";
import { onHead } from "../motion/onHead";
import { jointsOf } from "../motion/solver";
import { mix } from "../motion/vec";
import type { Limb } from "../physics/gearFall";
import { sampleActor, toWorld } from "./sampling";
import type { ActorTrack } from "./types";

/** On the head as it is drawn: inside a cap, with a little room, and down to the chin. */
const SKULL: Vec3[] = [
  [0, 1.741, 0.025],
  [0, 1.741, 0.085],
];
/** Metres: a hat sits on it, and has a little room all around. */
export const SKULL_RADIUS = 0.069;
const FACE: Vec3[] = [
  [0, 1.694, 0.093],
  [0, 1.62, 0.104],
];

/** Somebody as a few capsules, for a hat that falls past them. The head comes first. */
export const limbsOf = (track: ActorTrack, t: number, skullRadius = SKULL_RADIUS): Limb[] => {
  const { root, scale, pose } = sampleActor(track, t);
  const joints = jointsOf(pose);
  const limb = (from: Vec3, to: Vec3, radius: number): Limb => ({
    from: toWorld(root, scale, from),
    to: toWorld(root, scale, to),
    radius: radius * scale,
  });
  const [skull, face] = [SKULL, FACE].map((line) => line.map((p) => onHead(pose, p)));
  const side = (s: "l" | "r") => [
    limb(joints[`upperarm_${s}`], joints[`lowerarm_${s}`], 0.055),
    limb(joints[`thigh_${s}`], joints[`calf_${s}`], 0.085),
  ];
  const neck = mix(joints.upperarm_l, joints.upperarm_r, 0.5);
  // The ball at its end stays below the shoulders.
  const chest = mix(neck, joints.pelvis, 0.3);
  return [
    limb(skull[0], skull[1], skullRadius),
    limb(face[0], face[1], 0.06),
    limb(joints.upperarm_l, joints.upperarm_r, 0.065),
    limb(joints.pelvis, chest, 0.13),
    ...side("l"),
    ...side("r"),
  ];
};
