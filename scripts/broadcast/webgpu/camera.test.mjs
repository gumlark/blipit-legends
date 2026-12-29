import assert from "node:assert/strict";
import test from "node:test";

import { shotAt } from "./camera.mjs";
import { sequence } from "./comparison.mjs";

const first = [19, 0.064, -19];
const ball = [18.9, 1, -19.1];
const runner = [15, 1, -15];
const at = (moment, lens, offset, moving = ball) =>
  shotAt(moment, lens, offset, ball, moving, runner, first);

test("the original catch, force, bounce and seam cameras remain available", () => {
  for (const moment of ["catch", "force"])
    assert.deepEqual(at(moment, "play", 0), { eye: [23, 1.65, -14], aim: [19, 0.85, -19] });
  assert.deepEqual(at("bounce", "play", 0).aim, [ball[0], 0.32, ball[2]]);
  assert.deepEqual(at("bounce", "detail", 0).aim, ball);
});

test("fixed close-ups hold their anchor while tracking follows the sampled subject", () => {
  const next = [19.2, 1.1, -18.8];
  for (const moment of ["catch", "force", "pitch", "bat", "run", "bounce"]) {
    assert.deepEqual(at(moment, "close", -2), at(moment, "close", 2, next));
    assert.deepEqual(at(moment, "detail", 2, next).aim, next);
  }
  assert.deepEqual(at("pitch", "move", 1, next).aim, next);
  assert.deepEqual(at("run", "move", 1, next).aim, runner);
});

test("each moving camera advances smoothly, seeks identically and repeats the whole sweep", () => {
  for (const moment of ["catch", "force", "pitch", "bat", "run", "bounce"]) {
    const path = sequence.map((offset) => at(moment, "move", offset));
    assert.deepEqual(path.slice(0, 45), path.slice(135));
    assert.notDeepEqual(path[0].eye, path[44].eye);
    for (let i = 44; i > 0; i--) {
      assert.deepEqual(at(moment, "move", sequence[i]), path[i]);
      const step = Math.hypot(...path[i].eye.map((v, j) => v - path[i - 1].eye[j]));
      assert.ok(step > 0 && step < 0.25);
    }
  }
});
