import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./frames.mjs", import.meta.url));
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "blipit-video-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, "source with spaces.mp4");
  const out = join(dir, "sample");
  const sample = (from, to, clip = input) =>
    spawnSync(
      process.execPath,
      [script, clip, "--from", from, "--to", to, "--fps", "10", "--out", out],
      { encoding: "utf8", windowsHide: true, timeout: 30000 },
    );
  return { input, out, sample };
}

test("reports original PTS on uneven cuts with a nonzero stream start and missing frames", (t) => {
  const { input, out, sample } = fixture(t);
  // Presentation starts at 2 s. Frames 6 and 7 are deliberately missing.
  execFileSync(
    "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-n",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=96x64:rate=10:duration=2",
      "-vf",
      "select='not(eq(n,6)+eq(n,7))',setpts=PTS+2/TB",
      "-fps_mode",
      "passthrough",
      "-threads",
      "1",
      "-c:v",
      "mpeg4",
      "-video_track_timescale",
      "1000",
      input,
    ],
    { windowsHide: true, timeout: 20000 },
  );
  const gap = sample("0.55", "0.79");
  assert.equal(gap.status, 1);
  assert.match(gap.stderr, /No frames/);
  assert.equal(existsSync(out), false);
  const cut = sample("0.415", "1");
  assert.equal(cut.status, 0, cut.stderr);
  const manifest = join(out, "frames.json");
  const contents = readFileSync(manifest, "utf8");
  const { origin, timeBase, frames } = JSON.parse(contents);
  assert.equal(origin, 2);
  assert.equal(timeBase, "1/1000");
  assert.deepEqual(
    frames.map((f) => [f.pts, f.seconds]),
    [
      [2500, 0.5],
      [2800, 0.8],
      [2900, 0.9],
    ],
  );
  for (const f of frames) assert.ok(readFileSync(join(out, f.file)).length > 0);
  assert.equal(sample("0", "1").status, 1);
  assert.equal(readFileSync(manifest, "utf8"), contents);
});

test("rejects remote, invalid or over-budget sources without leaving output", (t) => {
  const { input, out, sample } = fixture(t);
  writeFileSync(input, "unreadable media");
  for (const [result, reason] of [
    [sample("0", "1", "https://example.invalid/movie.mp4"), /local paths only/],
    [sample("0", "5"), /at most 48/],
    [sample("0", "1"), /ffprobe failed/],
  ]) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
    assert.equal(existsSync(out), false);
  }
});
