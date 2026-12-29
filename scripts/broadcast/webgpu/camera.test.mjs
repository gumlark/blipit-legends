import assert from "node:assert/strict";
import test from "node:test";

import { shotAt } from "./camera.mjs";
import { cycle, pitchAnchor, review, sequence, throughContact } from "./comparison.mjs";

test("the optional pitch review reaches bat contact without changing measured offsets", () => {
  assert.equal(cycle.length, 45);
  assert.equal(throughContact.length, 53);
  assert.deepEqual(throughContact.slice(0, 45), cycle);
  assert.equal(pitchAnchor + throughContact.at(-1), 0);
  for (let i = 1; i < throughContact.length; i++)
    assert.ok(Math.abs(throughContact[i] - throughContact[i - 1] - 1 / 3) < 1e-12);
});

test("restoring a still never overwrites the last replay sample in the same frame", async () => {
  for (const offsets of [cycle, throughContact]) {
    let frame = 0;
    const pictures = new Map();
    await review(
      offsets,
      async () => ++frame,
      () => true,
      (_, i) => pictures.set(frame, i),
      () => pictures.set(frame, "still"),
    );
    assert.equal(pictures.get(offsets.length), offsets.length - 1);
    assert.equal(pictures.get(offsets.length + 1), "still");
  }
});

test("loss during the final display interval cancels the stale restore", async () => {
  let frame = 0;
  await review(
    cycle,
    async () => ++frame,
    () => frame <= cycle.length,
    () => {},
    () => assert.fail("restored an obsolete surface"),
  );
  assert.equal(frame, 46);
});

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
