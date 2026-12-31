import { getMotionExit, getMotionInfo } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { legBends, momentOf } from "@blipit/scene3d/motion/testProbe";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { describe, expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { chooseSlide, isSlide, runBases, slidesAgainst } from "./baserunning";
import type { Bag } from "./fielding";
import { ScriptDraft } from "./scriptDraft";

const SLIDES = ["slide_feet", "slide_popup", "slide_hook", "slide_head"] as const;

describe.each(SLIDES)("%s", (slide) => {
  const { duration, markers } = getMotionInfo(slide);
  const moments = Array.from({ length: Math.floor(duration * 60) }, (_, i) =>
    momentOf(slide, i / 60, { side: "R" }),
  );

  it("stays on the dirt, not under it", () => {
    for (const { t, joints } of moments)
      for (const joint of ["calf_l", "calf_r", "hand_l", "hand_r", "pelvis"] as const)
        expect(joints[joint][1], `${joint} at ${t.toFixed(2)}`).toBeGreaterThan(0.035);
  });

  it("bends no leg further than a leg goes", () => {
    for (const { t, pose } of moments)
      for (const side of ["l", "r"] as const) {
        const { knee, hipSpread } = legBends(pose, side);
        expect(knee, `knee at ${t.toFixed(2)}`).toBeLessThan(155);
        expect(Math.abs(hipSpread), `hip at ${t.toFixed(2)}`).toBeLessThan(65);
      }
  });

  // Reported by Gumlark on 2026-12-22: "their feet broke". The feet kept the ground's angle in the
  // air, so they stuck out at right angles in the dive and lay twisted under the runner in the rest.
  it("turns no foot further than an ankle goes", () => {
    for (const { t, pose } of moments)
      for (const side of ["l", "r"] as const) {
        const { ankle, footTwist, footTilt } = legBends(pose, side);
        const at = `${side} foot at ${t.toFixed(2)}`;
        expect(ankle, `${at}, up`).toBeLessThan(40);
        expect(ankle, `${at}, pointed`).toBeGreaterThan(-55);
        expect(Math.abs(footTwist), `${at}, turned`).toBeLessThan(35);
        expect(Math.abs(footTilt), `${at}, on its side`).toBeLessThan(35);
      }
  });

  it("keeps its shoes out of the ground", () => {
    for (const { t, pose } of moments)
      for (const side of ["l", "r"] as const)
        expect(solePoint(pose, side)[1], `${side} at ${t.toFixed(2)}`).toBeGreaterThan(-0.015);
  });

  it("is down before it gets to the bag", () => {
    expect(momentOf(slide, markers.touch!, { side: "R" }).pose.pelvis[1]).toBeLessThan(0.25);
  });
});

const picked = (to: Bag, against: "steal" | "throw" | "force", hooks = true) =>
  new Set(
    Array.from({ length: 200 }, (_, i) => chooseSlide({ to, against, hooks }, cosmeticFor(`${i}`))),
  );

describe("which slide", () => {
  it("depends on the play", () => {
    expect(picked(1, "force")).toEqual(new Set(["slide_feet"]));
    expect(picked(1, "steal")).toEqual(new Set(["slide_head", "slide_hook", "slide_feet"]));
    expect(picked(2, "throw")).toEqual(new Set(SLIDES));
    expect(picked(3, "throw")).toEqual(new Set(["slide_head", "slide_hook", "slide_feet"]));
  });

  it("is a hook only on the side away from the tag", () => {
    for (const against of ["steal", "throw"] as const)
      for (const to of [1, 2, 3] as const)
        expect(picked(to, against, false)).not.toContain("slide_hook");
  });
});

describe("a slide in a run", () => {
  const slideAt = (side: "L" | "R", roll: number) => {
    const draft = new ScriptDraft(makeMatchupState());
    const batter = draft.add({
      role: "batter",
      team: 0,
      playerId: "p",
      at: [0, 0],
      yaw: 0,
      idle: "stand",
      side,
      equipment: { glove: "none", head: "helmet" },
    });
    const vary = { ...cosmeticFor("x"), next: () => roll };
    const slide = { against: "throw", vary } as const;
    runBases(draft, "batter", {
      from: "batter",
      to: 1,
      start: 1,
      arrive: 9.5,
      finish: "slide",
      slide,
    });
    return batter.track.segments.find(({ motion }) => isSlide(motion))!;
  };

  it("touches the bag exactly when the runner is due", () => {
    for (const roll of [0.1, 0.5, 0.7, 0.9]) {
      const { motion, t0, offset } = slideAt("R", roll);
      expect(t0 - offset + getMotionInfo(motion).markers.touch!).toBeCloseTo(9.5, 6);
    }
  });

  it("is never a hook for someone who does everything the other way round", () => {
    expect(slideAt("R", 0.7).motion).toBe("slide_hook");
    expect(slideAt("L", 0.7).motion).toBe("slide_feet");
  });
});

it("a catch out of the way moves the arm, not the catcher", () => {
  const usual = getMotionExit("catcher_receive", { side: "R" });
  expect(getMotionExit("catcher_receive", { side: "R", target: [0.8, 0.4, 0.9] })).toEqual(usual);
});

describe("what a runner is up against", () => {
  it("is a force only with every base behind them taken", () => {
    expect(slidesAgainst({ from: 0, to: 1 }, [1, 0, 0])).toBe("force");
    expect(slidesAgainst({ from: 1, to: 2 }, [1, 1, 0])).toBe("force");
    expect(slidesAgainst({ from: 1, to: 2 }, [0, 1, 0])).toBe("throw");
    expect(slidesAgainst({ from: 0, to: 2 }, [1, 0, 0])).toBe("throw");
    expect(slidesAgainst({ from: 2, to: 3 }, [1, 0, 1])).toBe("throw");
    expect(slidesAgainst({ from: "batter", to: 1 }, [0, 0, 0])).toBe("throw");
  });
});
