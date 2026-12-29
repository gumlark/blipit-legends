import assert from "node:assert/strict";
import test from "node:test";

import { comparison, sequence, timing, validate } from "./comparison.mjs";

test("every pass includes exact contact and equal samples before and after", () => {
  assert.equal(sequence.length, 180);
  assert.equal(sequence.filter((n) => n === 0).length, 4);
  assert.equal(sequence.at(-1), -sequence[0]);
  const intervals = sequence.map((_, i) => (i < 10 ? 60 : 20));
  assert.deepEqual(timing(intervals), {
    frames: 180,
    fps: 45,
    medianMs: 20,
    p95Ms: 60,
    over50ms: 10,
  });
  assert.throws(() => timing(intervals.slice(1)));
  assert.throws(() => timing(intervals.with(3, NaN)));
});

test("failed initialization and a failing first frame keep the legacy picture", async () => {
  let visible = "legacy";
  let disposed = 0;
  const select = comparison(
    "legacy",
    async (mode) => {
      if (mode === "gpu") throw Error("no adapter");
      return { dispose: () => disposed++ };
    },
    (surface, reason) => {
      if (surface !== "legacy") throw Error("shader error");
      visible = reason ?? surface;
    },
  );
  await select("gpu");
  assert.match(visible, /no adapter/);
  await select("forced");
  assert.match(visible, /shader error/);
  assert.equal(disposed, 1);
});

test("loss restores the baseline once and stale device events are ignored", async () => {
  let visible, lost;
  const disposed = [];
  const select = comparison(
    "legacy",
    async (mode, notify) => {
      lost = notify;
      return { mode, dispose: () => disposed.push(mode) };
    },
    (surface) => {
      visible = surface.mode ?? surface;
    },
  );
  await select("gpu");
  const stale = lost;
  lost("gone");
  assert.equal(visible, "legacy");
  await select("forced");
  stale("late");
  assert.equal(visible, "forced");
  await select("legacy");
  assert.deepEqual(disposed, ["gpu", "forced"]);
});

test("a device lost while opening never replaces the baseline", async () => {
  const shown = [];
  let disposed = false;
  const select = comparison(
    "legacy",
    async (_, lost) => {
      lost("during init");
      return {
        dispose() {
          disposed = true;
        },
      };
    },
    (surface) => shown.push(surface),
  );
  await select("gpu");
  assert.ok(disposed);
  assert.ok(shown.every((surface) => surface === "legacy"));
});

test("rejects a hidden throw discontinuity, early foot or floating bounce", () => {
  const read = (moment, offset) => ({
    incoming: true,
    gloveGapM: 0.001,
    clearanceM: 0,
    soles: [{ edgeM: -0.01, aboveBagM: offset < 0 ? 0.1 : 0 }],
  });
  validate(read);
  for (const [moment, bad] of [
    ["catch", { incoming: false }],
    ["catch", { gloveGapM: 0.06 }],
    ["force", { soles: [{ edgeM: -0.02, aboveBagM: 0 }] }],
    ["force", { soles: [{ edgeM: 0.01, aboveBagM: 0 }] }],
    ["bounce", { clearanceM: 0.002 }],
  ]) {
    assert.throws(() =>
      validate((m, tick) => ({ ...read(m, tick), ...(m === moment ? bad : {}) })),
    );
  }
});
