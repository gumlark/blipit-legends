import assert from "node:assert/strict";
import test from "node:test";
import { latestOnly } from "./flight.mjs";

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
