import { beforeAll, expect, it } from "vitest";

import { BodyCheck, loadParts } from "../renderer/characters/bodyCheck.testHelper";
import { armShift, shiftArms } from "./clearBody";
import { sampleMotion } from "./sample";

const HEAVY = { height: 1, heavy: 0.8, lean: 0, power: 0.6 };
const PUSHED = ["pitch_spent", "pitch_rub", "pitch_sign_nod", "runner_break"] as const;

let body: BodyCheck;
beforeAll(async () => {
  body = new BodyCheck(await loadParts("mid"));
});

it.each(PUSHED)("keeps a heavy player's arms out of his belly: %s", (name) => {
  const glove = name === "runner_break" ? "none" : "field";
  const deepest = Array.from({ length: 24 }, (_, i) => {
    const pose = sampleMotion(name, i * 0.13, { side: "R", style: 0.4 });
    const worn = { throws: "R", glove } as const;
    const moved = shiftArms(pose, armShift(pose, { build: HEAVY, ...worn }));
    return Math.max(0, ...body.look(moved, HEAVY, worn).map(({ depth }) => depth));
  });
  expect(Math.max(...deepest)).toBeLessThan(0.025);
});
