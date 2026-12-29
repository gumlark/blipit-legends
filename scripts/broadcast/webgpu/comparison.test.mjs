import assert from "node:assert/strict";
import test from "node:test";

import { onBag } from "./contact.mjs";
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

test("losing the idle baseline never replaces or disables a healthy candidate", async () => {
  const calls = [];
  const select = comparison(
    { id: "base" },
    async () => ({
      id: "gpu",
      dispose() {
        calls.push("disposed");
      },
    }),
    (surface) => calls.push(surface.id),
    () => calls.push("wait"),
  );
  await select("gpu");
  select.baselineLost();
  assert.equal(select.usable(), true);
  assert.equal(select.canSwitch(), false);
  await select("legacy");
  select.baselineRestored();
  assert.deepEqual(calls, ["base", "gpu"]);
  await select("legacy");
  assert.deepEqual(calls, ["base", "gpu", "base", "disposed"]);
});

test("losing both surfaces defers redraw until actual WebGL restoration", async () => {
  const calls = [];
  const select = comparison(
    { id: "base" },
    async () => ({
      id: "gpu",
      dispose() {
        calls.push("disposed");
      },
    }),
    (surface) => calls.push(surface.id),
    () => calls.push("wait"),
  );
  await select("gpu");
  select.baselineLost();
  select.failed("device lost");
  assert.equal(select.usable(), false);
  assert.deepEqual(calls, ["base", "gpu", "wait", "disposed"]);
  select.baselineRestored();
  assert.equal(select.usable(), true);
  assert.equal(calls.at(-1), "base");
});

test("a partly planted shadow stops at the diamond edge and preserves its UV gradient", () => {
  const quad = (x) =>
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ].map(([u, v]) => ({ x: x + u, z: v - 0.5, u, v }));
  const half = Math.SQRT1_2;
  assert.deepEqual(onBag(quad(2), half), []);
  const inside = quad(-0.5);
  assert.deepEqual(onBag(inside, half), inside);
  for (const x of [0.25, -1.25, 0.7, -1.7]) {
    const clipped = onBag(quad(x), half);
    assert.ok(clipped.length >= 3);
    for (const p of clipped) {
      assert.ok(Math.abs(p.x) + Math.abs(p.z) <= 1 + 1e-9);
      assert.ok(Math.abs(p.u - (p.x - x)) < 1e-9);
      assert.ok(Math.abs(p.v - (p.z + 0.5)) < 1e-9);
    }
  }
});
