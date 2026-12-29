import assert from "node:assert/strict";
import test from "node:test";
import { latestOnly } from "./flight.mjs";
import { evidenceFor, frameClock, fallbackEvidence } from "./evidence.mjs";

test("submitted samples snapshot the accepted clock before the Director moves", () => {
  const frame = { dataset: {} },
    canvas = { width: 1920, height: 1080 };
  const sample = { script: { event: { seq: 92 } }, time: 3.25, replaying: true };
  const write = evidenceFor(
    frame,
    { backend: "BrowserWebGpu", adapter: "test", acceleration: "unverified" },
    "submitted",
  );
  assert.equal(frame.dataset.frame, undefined);
  const clock = frameClock(sample, () => 2.1);
  sample.time = 4;
  write(clock, canvas);
  const first = JSON.parse(frame.dataset.frame);
  assert.equal(first.time, 3.25);
  assert.equal(first.contactSec, 2.1);
  assert.equal(first.phase, "submitted");
  assert.equal(first.replaying, true);
  assert.equal(first.width, 1920);
  assert.ok(first.atMs >= performance.timeOrigin);
  write(clock, canvas);
  const second = JSON.parse(frame.dataset.frame);
  assert.notEqual(second.token, first.token);
  assert.ok(second.token.endsWith("/2"));
  assert.equal(second.token.split("/")[0], first.token.split("/")[0]);
  const again = evidenceFor(frame, { backend: "BrowserWebGpu" }, "submitted");
  again(
    frameClock(sample, () => Infinity),
    canvas,
  );
  const fresh = JSON.parse(frame.dataset.frame);
  assert.notEqual(fresh.token, first.token);
  assert.equal(fresh.contactSec, null);
});

test("WebGL recovery records draw-return on the replacement canvas and stops on loss", () => {
  const canvas = { width: 1280, height: 720, dataset: {} };
  let lost = false;
  const renderer = {
    domElement: canvas,
    getContext: () => ({
      isContextLost: () => lost,
      getExtension: () => null,
      getParameter: () => "SwiftShader",
    }),
  };
  const write = fallbackEvidence(renderer, () => Infinity);
  write(null);
  const row = JSON.parse(canvas.dataset.frame);
  assert.equal(row.backend, "WebGL2");
  assert.equal(row.acceleration, "software");
  assert.equal(row.phase, "draw-return");
  assert.equal(row.contactSec, null);
  lost = true;
  write(null);
  assert.equal(JSON.parse(canvas.dataset.frame).token, row.token);
});

test("only one Rust draw in flight, then the newest Director frame", async () => {
  const calls = [];
  const first = Promise.withResolvers();
  const queue = latestOnly(async (frame) => {
    calls.push(frame);
    if (frame === 1) await first.promise;
  }, assert.fail);
  queue.offer(1);
  queue.offer(2);
  queue.offer(3);
  assert.deepEqual(calls, [1]);
  first.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [1, 3]);
  queue.close();
  queue.offer(4);
  assert.deepEqual(calls, [1, 3]);
});
test("a failed draw triggers recovery exactly once and discards stale frames", async () => {
  const calls = [],
    faults = [];
  const queue = latestOnly(
    async (frame) => {
      calls.push(frame);
      throw Error("lost");
    },
    (error) => faults.push(error.message),
  );
  queue.offer(1);
  queue.offer(2);
  await new Promise((resolve) => setImmediate(resolve));
  queue.offer(3);
  assert.deepEqual(calls, [1]);
  assert.deepEqual(faults, ["lost"]);
});
test("a stale rejection after unmount cannot reset a new TV session", async () => {
  const pending = Promise.withResolvers();
  const faults = [];
  const queue = latestOnly(
    () => pending.promise,
    (error) => faults.push(error),
  );
  queue.offer(1);
  queue.close();
  pending.reject(Error("ended"));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(faults, []);
});
