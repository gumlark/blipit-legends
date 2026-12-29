import assert from "node:assert/strict";
import test from "node:test";

import { checkSample, checkSize, endFrame, firstFrame, fps, shotFor, widths } from "./clip.mjs";

test("six hard cuts occupy exactly 24 seconds after the six-second master lead", () => {
  assert.equal(firstFrame, 6 * fps);
  assert.equal(endFrame, 30 * fps);
  const cuts = [
    "pitch/play/day",
    "bat/close/day",
    "run/move/sunset",
    "catch/play/night",
    "force/close/night",
    "bounce/detail/sunset",
  ];
  for (let i = 180; i < 900; i++) {
    const { moment, lens, light, j, pts, offset } = shotFor(i);
    assert.equal([moment, lens, light].join("/"), cuts[Math.floor((i - 180) / 120)]);
    assert.equal(j, (i - 180) % 120);
    assert.equal(pts, i / 30);
    assert.equal(offset, (j - 60) / 12);
    if (j > 0) assert.ok(Math.abs((offset - shotFor(i - 1).offset) / 50 - 1 / 600) < 1e-10);
  }
  for (const bad of [179, 900, 182.5, NaN]) assert.throws(() => shotFor(bad));
});

test("mismatched clocks, hidden actors and wrong native resolutions abort capture", () => {
  checkSample("run", 80, 130, 1, 3, [
    [0, 1],
    [1, 2],
  ]);
  assert.throws(() => checkSample("pitch", -9, 130, 1, 3, []));
  assert.throws(() => checkSample("bat", 0, 130, 1, 3, [[1.1, 2]]));
  assert.throws(() => checkSample("run", 80, 130, 3.2, 3, []));
  assert.throws(() => checkSample("force", 130, 130, NaN, 3, []));
  for (const w of widths) checkSize(w, [[w, (w * 9) / 16]]);
  assert.throws(() =>
    checkSize(3840, [
      [3840, 2160],
      [1920, 1080],
    ]),
  );
  assert.throws(() => checkSize(1280, []));
});
