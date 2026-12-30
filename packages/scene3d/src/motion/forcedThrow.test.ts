import { describe, expect, it } from "vitest";

import {
  bowedMoment,
  forcedMoment,
  forcedShare,
  mirroredMoment,
  throwByForce,
} from "./forcedThrow";
import { FORCED } from "./forcedThrows";
import { handFrame } from "./reach";
import { sampleMotion } from "./sample";
import { jointsOf } from "./solver";
import type { BodyPose } from "./types";
import {
  cross,
  dot,
  fromYawPitchRoll,
  length,
  multiply,
  normalize,
  rotate,
  scale,
  sub,
} from "./vec";

const thrown = FORCED["forces-three-quarter-fastball"];
const H = 0.0005;

/** How far the drawn right wrist bends and leans, in degrees, and how far the forearm is rolled. */
const wristOf = (pose: BodyPose) => {
  const joints = jointsOf(pose);
  const along = normalize(sub(joints.hand_r, joints.lowerarm_r));
  const upper = normalize(sub(joints.lowerarm_r, joints.upperarm_r));
  const hinge = cross(upper, along);
  const across = normalize(hinge);
  const front = cross(across, along);
  const fingers = normalize(pose.handDirR);
  const inward = scale(normalize(pose.palmR), -1);
  const side = cross(fingers, inward);
  const degrees = 180 / Math.PI;
  const rolled = (Math.atan2(dot(inward, across), dot(inward, front)) * degrees + 450) % 360;
  return {
    elbow: Math.asin(Math.min(1, length(hinge))) * degrees,
    forward: Math.asin(dot(inward, along)) * degrees,
    toThumb: Math.atan2(dot(side, along), dot(fingers, along)) * degrees,
    rolled: rolled - 180,
  };
};

describe("a throw that came out of forces", () => {
  it.each(Object.entries(FORCED))("%s lets the ball go as the forces made it", (_, thrown) => {
    const { release } = thrown;
    const [before, now] = [forcedMoment(thrown, -H).ball, forcedMoment(thrown, 0).ball];
    expect(length(sub(now, release.at))).toBeLessThan(0.002);
    // Its places are counted for the reference athlete, and the pitcher it was made with was taller.
    const speed = length(scale(sub(now, before), 1 / H));
    expect(speed).toBeGreaterThan(length(release.velocity) * 0.94);
    expect(speed).toBeLessThan(length(release.velocity) * 1.02);
  });

  it.each(Object.entries(FORCED))("%s comes in and goes out gently", (_, thrown) => {
    const last = thrown.from + thrown.every * (thrown.rows.length - 1);
    expect(forcedShare(thrown, thrown.from - 0.01)).toBe(0);
    expect(forcedShare(thrown, last + 0.01)).toBe(0);
    expect(forcedShare(thrown, 0)).toBe(1);
    for (let t = thrown.from; t < last; t += 0.005)
      expect(Math.abs(forcedShare(thrown, t + 0.005) - forcedShare(thrown, t))).toBeLessThan(0.08);
  });

  // Measured in healthy wrists: 80 degrees forward, 70 back, 30 toward the little finger, 20 to the
  // thumb, and the forearm rolls 80 either way. Drawn arms are a little longer than the thrower's.
  // That is why it may go 15% past the wrist's reach here and 10 degrees past the forearm's. It looks
  // as long as the throw has the whole body, until about 55 ms after the release.
  it.each(Object.entries(FORCED))(
    "%s asks nothing of a wrist that no wrist can do",
    (_, thrown) => {
      const { from, every, rows, motion } = thrown;
      const last = from + every * (rows.length - 1);
      for (let after = -0.1; after < last; after += 0.004) {
        const share = forcedShare(thrown, after);
        if (share < 0.99) continue;
        const own = sampleMotion(motion.name, 1, { side: "R" });
        const pose = throwByForce(own, forcedMoment(thrown, after), { share, throws: "R" });
        const { elbow, forward, toThumb, rolled } = wristOf(pose);
        const when = `${(after * 1000).toFixed(0)} ms from letting go`;
        const bent = Math.hypot(
          forward / (forward > 0 ? 80 : 70),
          toThumb / (toThumb > 0 ? 20 : 30),
        );
        expect(bent, `${when}: ${forward.toFixed(0)}, ${toThumb.toFixed(0)}`).toBeLessThan(1.15);
        if (elbow > 20) expect(Math.abs(rolled), `${when}: rolled`).toBeLessThan(90);
      }
    },
  );

  it("starts a pitcher's pitches from the same movement, so that the hitter can't tell them apart", () => {
    expect(FORCED["forces-three-quarter-curveball"].motion).toEqual(
      FORCED["forces-three-quarter-fastball"].motion,
    );
  });

  it("lets the ball go from four clearly different heights, over the top to under the belt", () => {
    const heights = (["overhand", "three-quarter", "sidearm", "submarine"] as const).map(
      (form) => FORCED[`forces-${form}-fastball`].release.at[1],
    );
    for (let i = 1; i < heights.length; i += 1)
      expect(heights[i - 1]! - heights[i]!).toBeGreaterThan(0.1);
  });

  it("keeps the head more level than a trunk that leans far over", () => {
    const moment = forcedMoment(FORCED["forces-submarine-fastball"], 0);
    const pose = sampleMotion("pitch_windup", 1, { side: "R" });
    const up = ({ pelvisRot, chestRot, headRot }: typeof pose, head: boolean) => {
      const chest = multiply(fromYawPitchRoll(pelvisRot), fromYawPitchRoll(chestRot));
      return rotate(head ? multiply(chest, fromYawPitchRoll(headRot)) : chest, [0, 1, 0]);
    };
    const thrownPose = throwByForce(pose, moment, { share: 1, throws: "R" });
    const turned = (head: boolean) => Math.acos(dot(up(pose, head), up(thrownPose, head)));
    expect(turned(true)).toBeLessThan(turned(false) * 0.7);
  });

  it("bends the whole throw over the front foot to aim lower, and leaves it alone without a bow", () => {
    const moment = forcedMoment(thrown, 0);
    expect(bowedMoment(moment, 0)).toBe(moment);
    const low = bowedMoment(moment, 0.03);
    expect(low.ball[1]).toBeLessThan(moment.ball[1]);
    // Hand and ball keep their places on each other.
    expect(length(sub(low.ball, low.wrist))).toBeCloseTo(length(sub(moment.ball, moment.wrist)));
  });

  it("is the mirror image for a left-hander", () => {
    const moment = forcedMoment(thrown, 0);
    const other = mirroredMoment(moment);
    expect(other.ball[0]).toBeCloseTo(-moment.ball[0]);
    const pose = sampleMotion("pitch_windup", 1, { side: "R" });
    const right = throwByForce(pose, moment, { share: 1, throws: "R" });
    const left = throwByForce(pose, other, { share: 1, throws: "L" });
    expect(left.handL[0]).toBeCloseTo(-right.handR[0]);
    expect(left.handDirL[2]).toBeCloseTo(right.handDirR[2]);
    expect(left.pelvisRot[0]).toBeCloseTo(-right.pelvisRot[0]);
  });

  it("turns the hand as the throw has it, and leaves a pose alone without a share", () => {
    const moment = forcedMoment(thrown, -0.05);
    const pose = sampleMotion("pitch_windup", 0.95, { side: "R" });
    const { handDirR, palmR } = throwByForce(pose, moment, { share: 1, throws: "R" });
    const turned = handFrame({ dir: handDirR, palm: palmR });
    expect(Math.abs(turned.reduce((sum, v, i) => sum + v * moment.hand[i]!, 0))).toBeCloseTo(1, 3);
    expect(throwByForce(pose, moment, { share: 0, throws: "R" })).toBe(pose);
    expect(dot(handDirR, handDirR)).toBeCloseTo(1);
  });
});
