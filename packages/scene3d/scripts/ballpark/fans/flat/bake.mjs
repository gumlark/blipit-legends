/**
 * Makes `flat.webp`, the pictures of spectators who are too far away to need a body:
 *
 *   node packages/scene3d/scripts/ballpark/fans/flat/bake.mjs
 *
 * Run it from the root of the repository after every change to `crowd.bin`, `faces.webp`,
 * `cloth.webp` or the layout in `crowd/flatSheet.ts`. It needs Python 3 with Pillow and NumPy.
 */
import { publicFiles } from "@blipit/scene3d/publicFiles";
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const scene3d = path.resolve(here, "../../../..");
const shots = mkdtempSync(path.join(tmpdir(), "flat-"));
const server = await createServer({
  configFile: false,
  root: here,
  plugins: [publicFiles()],
  logLevel: "warn",
  cacheDir: path.join(shots, "vite"),
  server: { port: 0, hmr: false, watch: null, fs: { allow: [path.resolve(scene3d, "../..")] } },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error(e.stack));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.shoot, undefined, { timeout: 60000 });
  const bodies = await page.evaluate(() => window.bodies);
  // The difference between a white and a black shirt is where the shirt is, and how light.
  const outfits = { plain: ["#000", "#000"], shirt: ["#fff", "#000"], cap: ["#000", "#fff"] };
  for (let body = 0; body < bodies; body++) {
    for (const [name, [shirt, cap]] of Object.entries(outfits)) {
      const url = await page.evaluate(([b, s, c]) => window.shoot(b, s, c), [body, shirt, cap]);
      writeFileSync(path.join(shots, `${body}-${name}.png`), Buffer.from(url.split(",")[1], "base64")); // prettier-ignore
    }
  }
  const { across, FLAT_PIXELS: cell } = await page.evaluate(() => window.layout);
  const out = path.join(scene3d, "public/broadcast/ballpark/flat.webp");
  const args = [path.join(here, "pack.py"), shots, out, bodies, across, cell.width, cell.height];
  execFileSync("python3", args.map(String), { stdio: "inherit" });
} finally {
  await browser.close();
  await server.close();
  rmSync(shots, { recursive: true, force: true });
}
