import { afterAll, expect, it } from "vitest";

import { getMotionInfo, jointsOf, loadPracticeMotion, sampleMotion } from "../index";
import { mirrorPose } from "../pose";
import { BAT, GRIP, handPoint } from "../skeleton";
import type { MotionParams } from "../types";
import { addScaled, length, normalize, sub } from "../vec";
import { dropRealSwings, loadRealSwings } from "./real";
import { gripOf } from "./recording";

afterAll(dropRealSwings);

it.each(["R", "L"] as const)(
  "keeps the %s hitter's own gather and stride until the measured swing takes over",
  async (side) => {
    const rows = await loadPracticeMotion();
    await loadRealSwings();
    const [, knob, tip] = rows[40];
    const axis = normalize(sub(tip, knob));
    const own = (v: typeof axis): typeof axis => (side === "R" ? v : [-v[0], v[1], v[2]]);
    const params: MotionParams = {
      side,
      target: own(addScaled(knob, axis, 0.69)),
      impact: {
        pivot: own(knob),
        direction: own(axis),
        omega: [0, 0, 0],
        gripOffset: 0.07,
      },
    };
    const { contact = 0 } = getMotionInfo("bat_swing", params).markers;
    for (const drill of [true, false]) {
      // During the gather, only the stroke's first boundary is needed.
      const [, start, end] = rows[0];
      const edge = own(normalize(sub(end, start)));
      const stroke = [
        {
          offset: -0.08,
          duration: 0.002,
          pivot: own(start),
          direction: edge,
          omega: [0, 0, 0],
          velocity: [0, 0, 0],
        },
      ] as const;
      const frame = (style: number, t: number) => {
        const p = sampleMotion("bat_swing", contact + t, {
          ...params,
          style: style / 16,
          impact: { ...params.impact!, drill, stroke },
        });
        return side === "R" ? p : mirrorPose(p);
      };
      const tall = frame(3, -0.21),
        wide = frame(1, -0.21);
      expect(tall.pelvis[1] - wide.pelvis[1]).toBeGreaterThan(0.02);
      expect(gripOf(tall)[1] - gripOf(wide)[1]).toBeGreaterThan(0.02);
      expect(length(sub(frame(2, -0.21).footL, wide.footL))).toBeGreaterThan(0.005);
      for (let style = 0; style <= 16; style++) {
        const contactPose = frame(style, 0);
        expect(contactPose).toEqual(frame(8, 0));
        expect(length(sub(gripOf(contactPose), addScaled(knob, axis, 0.07)))).toBeLessThan(0.001);
        let low = Infinity;
        for (let ms = -320; ms <= -80; ms += 5) {
          const p = frame(style, ms / 1000);
          const j = jointsOf(p);
          expect(j.ball_r[1]).toBeLessThan(0.05);
          low = Math.min(low, j.ball_l[1]);
          expect(j.ball_l[1] - low, `${drill} ${style} ${ms}`).toBeLessThan(0.01);
          const lower = handPoint("l", { wrist: j.hand_l, dir: p.handDirL, palm: p.palmL }, GRIP);
          expect(length(sub(lower, gripOf(p))), `lower ${drill} ${style} ${ms}`).toBeLessThan(
            0.002,
          );
          const upper = handPoint("r", { wrist: j.hand_r, dir: p.handDirR, palm: p.palmR }, GRIP);
          expect(
            length(sub(upper, addScaled(lower, p.batDir!, BAT.topHand))),
            `${drill} ${style} ${ms}`,
          ).toBeLessThan(0.002);
        }
      }
      expect(frame(1, 0.27).gripR).toBeLessThan(frame(2, 0.27).gripR);
    }
  },
);
