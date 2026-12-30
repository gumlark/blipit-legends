import type { Vec3 } from "../field/geometry";
import { REST_SKELETON } from "./skeleton";
import { jointsOf, solveTorso } from "./solver";
import type { BodyPose, Quat } from "./types";
import { add, fromYawPitchRoll, multiply, rotate, sub } from "./vec";

/** Which way the head of an unsolved pose is turned, in the actor's frame. */
export const headTurn = (pose: BodyPose): Quat =>
  multiply(solveTorso(pose, REST_SKELETON).chest, fromYawPitchRoll(pose.headRot));

/** Where a point of the reference head, or of something worn on it, is in the actor's frame. */
export const onHead = (pose: BodyPose, point: Vec3): Vec3 =>
  add(jointsOf(pose).head, rotate(headTurn(pose), sub(point, REST_SKELETON.bones.head.position)));
