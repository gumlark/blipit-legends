#!/usr/bin/env node
/**
 * Films the balls that paths.ts picked: today's path above, Rapier's below, in the game's own park.
 *
 *   yarn vite --port 5199 --host 127.0.0.1
 *   yarn tsx scripts/physics/ball-trial/clips/paths.ts /tmp/paths.json
 *   node scripts/physics/ball-trial/clips/film.mjs /tmp/paths.json <new folder> [frames a second]
 *
 * Needs ffmpeg. Playwright comes from the repository or from the machine.
 */
import { execFileSync } from "node:child_process";
import { log } from "node:console";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { loadPlaywright } from "../../../../.agents/skills/blipit-game-review/scripts/shared.mjs";

const [, , list, out, rate = "25"] = process.argv;
if (!list || !out) throw new Error("Usage: film.mjs <paths.json> <folder> [frames a second]");
const fps = Number(rate);
const clips = JSON.parse(readFileSync(list, "utf8"));
mkdirSync(out, { recursive: true });

const { chromium } = loadPlaywright();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => log("Page error:", error.message));
  // An empty page on the dev server, so that nothing of the game starts.
  await page.route("**/ball-trial-clip", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Clip</title>" }),
  );
  await page.goto("http://127.0.0.1:5199/ball-trial-clip");
  await page.evaluate(
    async (file) => {
      const { open } = await import(file);
      window.trial = await open();
    },
    `/@fs/${path.resolve(import.meta.dirname, "page.ts")}`,
  );
  for (const clip of clips) {
    const frames = mkdtempSync(path.join(tmpdir(), "ball-clip-"));
    const last = Math.min(9, Math.max(clip.today.at(-1)[0], clip.rapier.at(-1)[0]) + 0.6);
    const count = Math.ceil(last * fps);
    for (let i = 0; i < count; i++) {
      const picture = await page.evaluate(
        ([one, time, dt]) => window.trial.draw(one, time, dt),
        [clip, i / fps, i ? 1 / fps : 0],
      );
      const name = `${String(i).padStart(4, "0")}.jpg`;
      writeFileSync(path.join(frames, name), Buffer.from(picture.split(",")[1], "base64"));
    }
    const file = path.join(out, `${clip.name.toLowerCase().replace(/[^a-z]+/g, "-")}.mp4`);
    execFileSync("ffmpeg", [
      ...["-y", "-loglevel", "error", "-framerate", rate, "-i", path.join(frames, "%04d.jpg")],
      ...["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "21", "-movflags", "+faststart", file],
    ]);
    rmSync(frames, { recursive: true });
    log(file, `${count} pictures`);
  }
} finally {
  await browser.close();
}
