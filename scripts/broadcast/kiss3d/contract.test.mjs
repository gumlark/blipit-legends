import { clipFrame, resolution } from "./clip.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { sequence } from "../webgpu/comparison.mjs";
import { anchored, identity, measure } from "./contract.mjs";
import { shotAt } from "./camera.mjs";

test("actual adapter is mandatory and acceleration is never inferred", () => {
  assert.throws(() => identity("Gl"));
  assert.equal(identity("BrowserWebGpu", true).acceleration, "software");
  for (const name of ["SwiftShader", "device_type: Cpu", "llvmpipe", "WARP"])
    assert.equal(identity("BrowserWebGpu " + name).acceleration, "software");
  assert.equal(identity("BrowserWebGpu").acceleration, "unverified");
});

test("anchors preserve the original clock, script and independent bounce", () => {
  const fixture = {
    catch: { seq: 80, tick: 170, script: {} },
    force: { tick: 174 },
    bounce: { seq: 32, tick: 40 },
  };
  for (const [moment, tick] of Object.entries({
    pitch: -10,
    bat: 0,
    run: 124,
    catch: 170,
    force: 174,
    bounce: 40,
  })) {
    const { fixture: other, key } = anchored(fixture, moment);
    assert.equal(other[key].tick, tick);
    if (key === "catch") assert.equal(other.catch.script, fixture.catch.script);
  }
  assert.equal(fixture.catch.tick, 170);
});

test("static focus and moving target are distinct", () => {
  const focus = [0, 1, 2],
    ball = [3, 4, 5],
    runner = [6, 7, 8],
    first = [1, 0, 1];
  const shot = (moment, lens, t) => shotAt(moment, lens, t, focus, ball, runner, first);
  assert.deepEqual(shot("pitch", "play", 0).eye, [2.7, 3.2, -27]);
  assert.deepEqual(shot("run", "close", -2), shot("run", "close", 2));
  assert.equal(shot("run", "move", 1).aim, runner);
  assert.equal(shot("pitch", "move", 1).aim, ball);
  assert.equal(shot("force", "move", 1).aim, focus);
  assert.notDeepEqual(shot("bat", "move", -22 / 3).eye, shot("bat", "move", 22 / 3).eye);
});

test("one warm cycle, four measured cycles, last interval and loss cancellation", async () => {
  const offsets = [];
  let time = 0;
  const stats = await measure(
    (t) => offsets.push(t),
    () => (time += 16),
    () => {},
  );
  assert.deepEqual(offsets, [...sequence.slice(0, 45), ...sequence]);
  assert.equal(stats.frames, 180);
  assert.equal(stats.fps, 62.5);
  assert.equal(time, 226 * 16);
  await assert.rejects(
    measure(
      () => {},
      () => (time += 16),
      () => {
        throw Error("lost");
      },
    ),
    /lost/,
  );
});
test("frames 180 through 899 match the shared 30 fps cut exactly", () => {
  for (const h of [720, 1080, 1440, 2160])
    assert.deepEqual(resolution(String(h)), { width: (h / 9) * 16, height: h });
  assert.throws(() => resolution("900"));
  assert.throws(() => clipFrame(179));
  assert.throws(() => clipFrame(900));
  for (let i = 180; i < 900; i++) {
    const frame = clipFrame(i);
    const shot = Math.floor((i - 180) / 120);
    assert.equal(frame.moment, ["pitch", "bat", "run", "catch", "force", "bounce"][shot]);
    assert.equal(frame.light, ["day", "day", "sunset", "night", "night", "sunset"][shot]);
    assert.equal(frame.lens, ["play", "close", "move", "play", "close", "detail"][shot]);
    assert.equal(frame.offset, (((i - 180) % 120) - 60) / 12);
  }
});
