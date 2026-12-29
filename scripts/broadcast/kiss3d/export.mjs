// Explicit, local capture after scheduling a graphics slot. Start the Vite pilot first.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { resolution } from "./clip.mjs";

const { width, height } = resolution(process.argv[2] ?? 1080);
const folder = process.argv[3];
if (!folder || !path.isAbsolute(folder)) throw Error("Supply a new absolute scratch directory");
let monitor, browser, encoder, problem;
function stop(error) {
  problem ??= error;
  encoder?.kill();
  void browser?.close().catch(() => {});
}

async function memoryGuard() {
  if (process.platform !== "win32")
    throw Error("Use the frame API with an external memory monitor on this platform");
  monitor = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `
    $ErrorActionPreference='Stop'
    while ($true) {
      $m=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
      Write-Output ([Math]::Min([double]$m.AvailableBytes,([double]$m.CommitLimit-$m.CommittedBytes)))
      Start-Sleep -Seconds 1
    }`,
    ],
    { windowsHide: true, stdio: ["ignore", "pipe", "inherit"] },
  );
  monitor.on("error", stop);
  const lines = createInterface({ input: monitor.stdout });
  const ready = once(lines, "line");
  lines.on("line", (value) => {
    if (!(Number(value) > 7.5 * 2 ** 30)) stop(Error("Approaching memory floor"));
  });
  lines.on("close", () => stop(Error("Memory monitor stopped")));
  const [value] = await Promise.race([ready, once(lines, "close")]);
  if (!(Number(value) >= 9 * 2 ** 30)) throw Error("Need 9 GiB physical and commit headroom");
}

async function capture() {
  await memoryGuard();
  if (problem) throw problem;
  await mkdir(folder);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  if (problem) throw problem;
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
  });
  page.on("pageerror", stop);
  await page.goto("http://127.0.0.1:5197/?height=" + height);
  await page.waitForFunction(
    () =>
      typeof globalThis.exportKissFrame === "function" ||
      document.querySelector("[role=status]")?.textContent.includes("unavailable"),
    null,
    { timeout: 120000 },
  );
  const frames = [];
  let exit;
  for (let i = 180; i < 900; i++) {
    if (problem) throw problem;
    const { png, meta } = await page.evaluate((index) => {
      if (!globalThis.exportKissFrame)
        throw Error(document.querySelector("[role=status]").textContent);
      return globalThis.exportKissFrame(index);
    }, i);
    if (problem) throw problem;
    if (frames.length && (frames[0].adapter !== meta.adapter || frames[0].backend !== meta.backend))
      throw Error("Backend changed");
    if (meta.buffer[0] !== width || meta.buffer[1] !== height)
      throw Error("Physical surface mismatch");
    if ((i - 180) % 120 === 60)
      console.log(i, meta.moment, meta.seq, meta.tick, meta.time, meta.bounds);
    const bytes = Buffer.from(png, "base64");
    if (bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height || meta.i !== i)
      throw Error("Unexpected frame");
    if (i === 180) {
      console.log(meta.backend, meta.acceleration, meta.adapter);
      const name =
        "kiss3d-reduced-180-899-" + meta.backend + "-" + height + "-" + meta.acceleration + ".mp4";
      encoder = spawn(
        "ffmpeg",
        [
          "-hide_banner",
          "-loglevel",
          "error",
          "-n",
          "-f",
          "image2pipe",
          "-framerate",
          "30",
          "-threads",
          "1",
          "-c:v",
          "png",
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
          "-vf",
          "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
          "-colorspace",
          "bt709",
          "-color_primaries",
          "bt709",
          "-color_trc",
          "bt709",
          "-color_range",
          "tv",
          "-r",
          "30",
          "-fps_mode",
          "cfr",
          path.join(folder, name),
        ],
        { windowsHide: true, stdio: ["pipe", "ignore", "inherit"] },
      );
      encoder.on("error", stop);
      encoder.stdin.on("error", stop);
      exit = new Promise((resolve) => encoder.once("close", resolve));
    }
    await new Promise((resolve, reject) =>
      encoder.stdin.write(bytes, (error) => (error ? reject(error) : resolve())),
    );
    frames.push(meta);
  }
  encoder.stdin.end();
  if ((await exit) !== 0 || problem) throw problem ?? Error("FFmpeg failed");
  await writeFile(path.join(folder, "frames.json"), JSON.stringify(frames), { flag: "wx" });
  console.log("720 pilot frames (180–899) at 30 fps", folder);
}
const limit = setTimeout(() => stop(Error("Capture exceeded 15 minutes")), 15 * 60 * 1000);
try {
  await capture();
} finally {
  clearTimeout(limit);
  if (encoder?.exitCode === null) encoder.kill();
  await browser?.close().catch(() => {});
  monitor?.kill();
}
