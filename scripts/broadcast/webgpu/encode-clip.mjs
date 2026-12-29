import { execFile, spawn } from "node:child_process";
import { mkdir, open, rename } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import { checkSize, endFrame, firstFrame, fps, widths } from "./clip.mjs";

const execute = promisify(execFile);
const flags = { windowsHide: true };

/** Inspect the encoder result before publishing a complete sidecar. */
async function verify(path, info) {
  const { stdout } = await execute(
    "ffprobe",
    ["-v", "error", "-show_streams", "-of", "json", path],
    flags,
  );
  const { streams } = JSON.parse(stdout);
  const [s] = streams;
  if (
    streams.length !== 1 ||
    s.codec_name !== "h264" ||
    s.pix_fmt !== "yuv420p" ||
    s.width !== info.width ||
    s.height !== info.height ||
    s.color_space !== "bt709" ||
    s.color_transfer !== "bt709" ||
    s.color_primaries !== "bt709" ||
    s.r_frame_rate !== fps + "/1" ||
    s.avg_frame_rate !== fps + "/1" ||
    Number(s.nb_frames) !== endFrame - firstFrame ||
    Number(s.duration) !== 24
  )
    throw Error("Encoded pilot segment failed verification");
}

/**
 * Called only by a resource-guarded capture session with a fresh local Playwright page.
 * The caller owns the browser, Vite server and empty output parent. No CLI auto-launch.
 * @param {{page: import("playwright").Page, origin: string, mode: "gpu"|"forced",
 *          output: string, ceiling?: number}} options
 */
export async function encodeClip({ page, origin, mode, output, ceiling = widths[0] }) {
  const url = new URL("/capture.html", origin);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password)
    throw Error("Use the isolated loopback Vite server");
  if (!["gpu", "forced"].includes(mode) || !widths.includes(ceiling))
    throw Error("Invalid capture settings");
  let failure;
  const fail = (e) => {
    failure ??= e;
  };
  const consoleError = (msg) => {
    if (msg.type() === "error") fail(Error(msg.text().slice(0, 500)));
  };
  page.on("pageerror", fail);
  page.on("console", consoleError);
  let encoder, closed, ledger;
  try {
    await page.goto(url.href, { waitUntil: "load" });
    if (new URL(page.url()).origin !== url.origin) throw Error("Unexpected capture origin");
    const info = await page.evaluate(
      async ([mode, ceiling]) => {
        window.clip = await window.prepareClip(mode, ceiling);
        return window.clip.info;
      },
      [mode, ceiling],
    );
    if (failure) throw failure;
    const stem =
      "three-" +
      (mode === "gpu" ? "webgpu" : "webgl2") +
      "-reduced-" +
      info.width +
      "x" +
      info.height;
    const dir = join(output, stem);
    await mkdir(dir);
    const partial = join(dir, "encoding.mp4");
    const video = join(dir, stem + ".mp4");
    const pending = join(dir, "incomplete.jsonl");
    const report = join(dir, stem + ".jsonl");
    ledger = await open(pending, "wx");
    await ledger.writeFile(
      JSON.stringify({
        ...info,
        codec: "libx264",
        crf: 15,
        fps,
        firstFrame,
        endFrameExclusive: endFrame,
        agent: await page.evaluate(() => navigator.userAgent),
      }) + "\n",
    );
    encoder = spawn(
      "ffmpeg",
      [
        "-nostdin",
        "-n",
        "-v",
        "error",
        "-f",
        "image2pipe",
        "-framerate",
        String(fps),
        "-c:v",
        "png",
        "-threads",
        "1",
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-preset",
        "veryfast",
        "-crf",
        "15",
        "-pix_fmt",
        "yuv420p",
        "-vf",
        "scale=out_color_matrix=bt709:out_range=tv",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-colorspace",
        "bt709",
        "-fps_mode",
        "cfr",
        "-r",
        String(fps),
        "-movflags",
        "+faststart",
        partial,
      ],
      { ...flags, stdio: ["pipe", "ignore", "inherit"] },
    );
    closed = new Promise((resolve) => encoder.once("close", resolve));
    encoder.on("error", fail);
    encoder.stdin.on("error", fail);
    for (let i = firstFrame; i < endFrame; i++) {
      if (failure) throw failure;
      const { png, audit } = await page.evaluate((frame) => window.clip.frame(frame), i);
      if (failure) throw failure;
      if (audit.frame !== i || audit.backend !== info.backend)
        throw Error("Frame or backend changed");
      const bytes = Buffer.from(png, "base64");
      if (bytes.toString("ascii", 12, 16) !== "IHDR") throw Error("Invalid PNG");
      checkSize(info.width, [audit.native, [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]]);
      // Await each write. The next frame cannot begin while the pipe is full.
      await new Promise((resolve, reject) => {
        encoder.stdin.write(bytes, (error) => (error ? reject(error) : resolve()));
      });
      await ledger.writeFile(JSON.stringify(audit) + "\n");
    }
    encoder.stdin.end();
    await page.evaluate(() => window.clip.finish());
    if ((await closed) !== 0) throw Error("Encoder failed");
    if (failure) throw failure;
    await ledger.close();
    ledger = undefined;
    await verify(partial, info);
    await rename(partial, video);
    await rename(pending, report);
    return { video, report, info };
  } finally {
    page.off("pageerror", fail);
    page.off("console", consoleError);
    if (encoder && encoder.exitCode === null) {
      encoder.stdin.destroy();
      encoder.kill();
      await closed;
    }
    await ledger?.close();
  }
}
