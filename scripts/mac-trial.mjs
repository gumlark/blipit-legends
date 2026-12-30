/** Prints which graphics the test browser draws with. */
import { chromium } from "@playwright/test";

for (const [name, options] of [
  ["as the tests start it", {}],
  ["full Chromium", { channel: "chromium" }],
  ["full Chromium with Metal", { channel: "chromium", args: ["--use-angle=metal"] }],
]) {
  if (process.platform !== "darwin" && /Metal/.test(name)) continue;
  const browser = await chromium.launch(options);
  const page = await browser.newPage();
  const found = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1280, height: 800 });
    const gl = canvas.getContext("webgl2");
    if (!gl) return "no WebGL";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  });
  console.log(`${process.platform}, ${name}: ${found}`);
  await browser.close();
}
